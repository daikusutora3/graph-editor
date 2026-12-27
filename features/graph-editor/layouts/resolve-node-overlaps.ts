import { runTask } from "../compute/run-in-slices";
import type { GraphModel, NodePositionMap } from "../core/graph/model";
import {
  GRAPH_MAX_ABS_COORDINATE,
  type GraphPosition,
  hasGraphCoordinatePositions,
} from "../core/graph/graph-coordinates";
import { NODE_SIZE_PX, nodeGeometryWidth } from "../core/graph/node-size";
import { tryRustOverlaps } from "../compute/wasm-layouts";

export const OVERLAP_GAP_PX = 12;
const REQUIRED_DISTANCE = NODE_SIZE_PX + OVERLAP_GAP_PX;
export type OverlapResult = {
  positions: NodePositionMap;
  status: "unchanged" | "resolved" | "unresolved";
  remainingPairs: number;
};

export function resolveNodeOverlaps(model: GraphModel): OverlapResult {
  return runTask(createOverlapTask(model));
}

export function* createOverlapTask(
  model: GraphModel,
): Generator<void, OverlapResult> {
  const nodes = model.nodes.toSorted(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
  // Keep the solver in the same order as the span and Wasm arrays. Convert
  // back to IDs only once, when returning the completed layout.
  const initialPoints = () => nodes.map(({ x, y }) => ({ x, y }));
  let points = initialPoints();
  const positionsById = (): NodePositionMap =>
    Object.fromEntries(nodes.map((node, index) => [node.id, points[index]!]));
  const spans = nodes.map((node) =>
    Math.max(
      0,
      (nodeGeometryWidth({
        ...node,
        label: model.settings.showNodeLabels ? node.label : "",
      }) -
        NODE_SIZE_PX) /
        2,
    ),
  );
  let changed = false;
  yield;
  const rustResult = tryRustOverlaps(nodes, spans, model.settings.snapToGrid);
  if (rustResult) {
    for (const [index, point] of points.entries()) {
      point.x = rustResult.coordinates[index * 2]!;
      point.y = rustResult.coordinates[index * 2 + 1]!;
    }
    return yield* finish(rustResult.remainingPairs, rustResult.changed);
  }
  // Separating a pair can affect every subsequent pair. Always keep the
  // original document order when moving points, even after a sorted scan.
  function* separatePairs() {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!;
      for (let j = i + 1; j < points.length; j++) {
        if (j % 64 === 0) yield;
        const b = points[j]!;
        const dy = b.y - a.y;
        if (Math.abs(dy) >= REQUIRED_DISTANCE) continue;
        const dx = b.x - a.x;
        const gapX = Math.max(0, Math.abs(dx) - spans[i]! - spans[j]!);
        if (gapX >= REQUIRED_DISTANCE) continue;
        const distance = Math.hypot(gapX, dy);
        if (distance >= REQUIRED_DISTANCE - 0.00001) continue;
        moved = true;

        const ux = distance > 0.00001 ? (Math.sign(dx) * gapX) / distance : 0;
        const uy = distance > 0.00001 ? dy / distance : (i + j) % 2 ? 1 : -1;
        const push = (REQUIRED_DISTANCE - distance + 0.001) / 2;
        let mx = ux * push,
          my = uy * push;
        if (model.settings.snapToGrid) {
          mx = Math.sign(mx) * Math.ceil(Math.abs(mx) / 24) * 24;
          my = Math.sign(my) * Math.ceil(Math.abs(my) / 24) * 24;
        }
        a.x -= mx;
        a.y -= my;
        b.x += mx;
        b.y += my;
        if (model.settings.snapToGrid) {
          for (const point of [a, b]) {
            point.x = Math.round(point.x / 24) * 24;
            point.y = Math.round(point.y / 24) * 24;
          }
        }
      }
    }
    return moved;
  }
  function* finish(
    remainingPairs: number,
    moved: boolean,
  ): Generator<void, OverlapResult> {
    if (!translateIntoCoordinateRange(points, model.settings.snapToGrid)) {
      points = initialPoints();
      return {
        positions: positionsById(),
        remainingPairs: yield* countPairs(points, spans),
        status: "unresolved",
      };
    }
    return {
      positions: positionsById(),
      remainingPairs,
      status: remainingPairs ? "unresolved" : moved ? "resolved" : "unchanged",
    };
  }

  if ((yield* countPairs(points, spans, 1)) === 0) {
    return {
      positions: positionsById(),
      remainingPairs: 0,
      status: "unchanged",
    };
  }
  for (let step = 0; step < 128; step++) {
    if (!(yield* separatePairs())) return yield* finish(0, changed);
    changed = true;
  }

  if ((yield* countPairs(points, spans, 1)) > 0) {
    for (let j = 1; j < nodes.length; j++) {
      const b = points[j]!;
      for (let pass = 0; pass < nodes.length; pass++) {
        let moved = false;
        for (let i = 0; i < j; i++) {
          if (i % 64 === 0) yield;
          const a = points[i]!;
          const dy = b.y - a.y;
          if (Math.abs(dy) >= REQUIRED_DISTANCE) continue;
          const gapX = Math.max(0, Math.abs(b.x - a.x) - spans[i]! - spans[j]!);
          if (
            gapX >= REQUIRED_DISTANCE ||
            Math.hypot(gapX, dy) >= REQUIRED_DISTANCE - 0.00001
          )
            continue;
          b.y =
            a.y +
            Math.sqrt(REQUIRED_DISTANCE * REQUIRED_DISTANCE - gapX * gapX) +
            0.001;
          if (model.settings.snapToGrid) b.y = Math.ceil(b.y / 24) * 24;
          moved = true;
          changed = true;
        }
        if (!moved) break;
      }
    }
  }
  const remainingPairs = yield* countPairs(points, spans);
  return yield* finish(remainingPairs, changed);
}

/** Sweep the less crowded axis when only counting, without reordering moves. */
function* countPairs(
  points: GraphPosition[],
  spans: number[],
  limit = Infinity,
) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  const sorted = points.map((point, index) => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
    return { index, point };
  });
  const maxSpan = Math.max(0, ...spans);
  const horizontal =
    (maxX - minX) / (REQUIRED_DISTANCE + maxSpan * 2) >
    (maxY - minY) / REQUIRED_DISTANCE;
  sorted.sort(
    horizontal
      ? (a, b) => a.point.x - b.point.x
      : (a, b) => a.point.y - b.point.y,
  );

  let remaining = 0;
  for (let i = 0; i < sorted.length; i++) {
    yield;
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      const dx = Math.abs(b.point.x - a.point.x);
      const dy = Math.abs(b.point.y - a.point.y);
      // A later node can have a larger span. Bound both spans before breaking.
      if (
        horizontal
          ? dx - maxSpan - maxSpan >= REQUIRED_DISTANCE
          : dy >= REQUIRED_DISTANCE
      )
        break;
      if (j % 64 === 0) yield;
      if (dy >= REQUIRED_DISTANCE) continue;
      const first = Math.min(a.index, b.index);
      const second = Math.max(a.index, b.index);
      const gapX = Math.max(0, dx - spans[first]! - spans[second]!);
      if (
        gapX >= REQUIRED_DISTANCE ||
        Math.hypot(gapX, dy) >= REQUIRED_DISTANCE - 0.00001
      )
        continue;
      if (++remaining >= limit) return remaining;
    }
  }
  return remaining;
}

function translateIntoCoordinateRange(points: GraphPosition[], snap: boolean) {
  if (hasGraphCoordinatePositions(points)) return true;
  const offset = (axis: "x" | "y") => {
    const values = points.map((point) => point[axis]);
    if (!values.every(Number.isFinite)) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const step = snap ? 24 : 1;
    const lower = snap
      ? Math.ceil((-GRAPH_MAX_ABS_COORDINATE - min) / step) * step
      : -GRAPH_MAX_ABS_COORDINATE - min;
    const upper = snap
      ? Math.floor((GRAPH_MAX_ABS_COORDINATE - max) / step) * step
      : GRAPH_MAX_ABS_COORDINATE - max;
    if (lower > upper) return null;
    return lower > 0 ? lower : upper < 0 ? upper : 0;
  };
  const dx = offset("x"),
    dy = offset("y");
  if (dx === null || dy === null) return false;
  for (const point of points) {
    point.x += dx;
    point.y += dy;
  }
  return hasGraphCoordinatePositions(points);
}

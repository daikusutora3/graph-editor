import {
  type ResolvedEdgeRoutingOptions,
  edgeHasVisibleLabel,
} from "./edge-routing-shared";
import { scoreRustLoopObstacles } from "../../compute/wasm-routing";
import type { GraphNode, GraphEdge, EdgeId } from "../graph/model";
import { nodeGeometryWidth, nodeGeometryHeight } from "../graph/node-size";
import type { LoopPreparation } from "./edge-routing-loops";
import {
  normalizeLoopStepSize,
  type LoopPlacement,
  normalizeDegrees,
  loopLabelPoint,
  labelOverlap,
  labelTouchesSource,
  loopHitsNode,
  nativeLoopSamplePoints,
} from "./loop-geometry";

const LOOP_CLEARANCE_PX = 30;

export function* sizeLoopPlacements(
  source: GraphNode,
  automatic: GraphEdge[],
  layout: Map<EdgeId, LoopPlacement>,
  options: ResolvedEdgeRoutingOptions,
  preparation: LoopPreparation,
): Generator<void> {
  let minimumGap = 360,
    diagonal = 0;
  const angles: number[] = [];
  for (const [index, edge] of automatic.entries()) {
    if (index % 64 === 0) yield;
    options.work.units++;
    if (edgeHasVisibleLabel(edge)) {
      const size = preparation.size(edge, preparation.automaticIndexes[index]!);
      diagonal = Math.max(
        diagonal,
        Math.hypot(size.width + 2, size.height + 2),
      );
    }
    angles.push(((layout.get(edge.id)!.loopDirectionDeg % 360) + 360) % 360);
  }
  angles.sort((a, b) => a - b);
  for (let index = 0; index < angles.length; index++) {
    if (index % 64 === 0) yield;
    options.work.units++;
    const angle = angles[index]!,
      next = angles[(index + 1) % angles.length]!;
    minimumGap = Math.min(
      minimumGap,
      index + 1 === angles.length ? next + 360 - angle : next - angle,
    );
  }
  const minimumRadius =
    automatic.length > 1
      ? diagonal / (2 * Math.sin((minimumGap * Math.PI) / 360))
      : 0;
  const halfWidth = nodeGeometryWidth(source) / 2;
  for (const [index, edge] of automatic.entries()) {
    yield;
    const route = layout.get(edge.id)!;
    const factor = 1.4 * Math.cos((route.loopSweepDeg * Math.PI) / 360);
    let step = Math.max(
      automatic.length >= 8 && diagonal > 0 ? 50 : 40,
      minimumRadius / Math.max(0.01, factor),
    );
    for (const sign of [-1, 1]) {
      const angle =
        ((route.loopDirectionDeg - 90 + (sign * route.loopSweepDeg) / 2) *
          Math.PI) /
        180;
      step = Math.max(
        step,
        (preparation.extent(halfWidth, nodeGeometryHeight(source) / 2, angle) +
          6) /
          1.4,
      );
    }
    route.loopStepSizePx = Number.isFinite(step)
      ? normalizeLoopStepSize(Math.ceil(step))
      : 180;
    if (step > 180) route.status = "unresolved";
    const size = preparation.size(edge, preparation.automaticIndexes[index]!);
    while (
      edgeHasVisibleLabel(edge) &&
      labelTouchesSource(source, loopLabelPoint(source, route), size) &&
      route.loopStepSizePx < 180
    ) {
      yield;
      options.work.units++;
      route.loopStepSizePx = Math.min(180, route.loopStepSizePx + 4);
    }
    for (const { edge: other, index: otherIndex } of preparation.fixed) {
      yield;
      options.work.units++;
      if (!edgeHasVisibleLabel(edge) || !edgeHasVisibleLabel(other)) continue;
      const fixed = layout.get(other.id)!;
      while (
        labelOverlap(
          loopLabelPoint(source, route),
          size,
          loopLabelPoint(source, fixed),
          preparation.size(other, otherIndex),
        ) &&
        route.loopStepSizePx < 180
      ) {
        yield;
        options.work.units++;
        route.loopStepSizePx = Math.min(180, route.loopStepSizePx + 4);
      }
    }
  }
}
export function* scoreLoopLayout(
  source: GraphNode,
  edges: GraphEdge[],
  layout: Map<EdgeId, LoopPlacement>,
  nodes: GraphNode[],
  options: ResolvedEdgeRoutingOptions,
  preparation: LoopPreparation,
): Generator<void, number> {
  const points: { x: number; y: number }[] = [];
  const routes = edges.map((edge) => layout.get(edge.id)!);
  const bundles = new Map<string, number>();
  let score = 0;
  for (const [edgeIndex, edge] of edges.entries()) {
    yield;
    const route = routes[edgeIndex]!;
    const manual =
      edge.routing?.loopDirectionDeg !== undefined ||
      edge.routing?.loopSweepDeg !== undefined;
    const key = `${route.loopDirectionDeg}:${route.loopSweepDeg}`;
    const bundle = bundles.get(key) ?? 0;
    bundles.set(key, bundle + 1);
    const point = loopLabelPoint(source, route, bundle);
    points.push(point);
    let collisions = route.status === "unresolved" ? 1 : 0;
    if (!manual) {
      score +=
        (normalizeLoopStepSize(route.loopStepSizePx) - 40) * 0.1 +
        Math.abs(
          normalizeDegrees(route.loopDirectionDeg - options.loopDirectionDeg),
        ) *
          0.001;
      if (
        edgeHasVisibleLabel(edge) &&
        labelTouchesSource(source, point, preparation.size(edge, edgeIndex))
      )
        collisions++;
      if (nodes.length > 0) {
        const samples = nativeLoopSamplePoints(
          source,
          route,
          preparation.extent,
        );
        yield;
        const rustScores = scoreRustLoopObstacles(
          nodes,
          samples,
          LOOP_CLEARANCE_PX,
          { x1: -Infinity, y1: -Infinity, x2: Infinity, y2: Infinity },
          true,
        );
        // Batch up to 576 samples on snapshots, but keep the same synchronous
        // draft boundary and yield before each potentially mutable obstacle.
        const batch = options.work.stableNodes ? 32 : 1;
        for (let index = 0; index < nodes.length; index++) {
          if (
            index > 0 &&
            (index % batch === 0 ||
              options.work.units >= (options.work.yieldAt ?? Infinity))
          )
            yield;
          if (rustScores) {
            const resultIndex = index * 3;
            options.work.units += rustScores[resultIndex + 1]!;
            collisions += rustScores[resultIndex + 2]!;
            continue;
          }
          // Charge the full sample count even when the first point hits.
          options.work.units += samples.length;
          if (loopHitsNode(samples, nodes[index]!, LOOP_CLEARANCE_PX))
            collisions++;
        }
      }
    }
    route.status = collisions ? "unresolved" : "ready";
    score += collisions * 1_000_000;
  }
  if (edges.length * edges.length > 4_000_000) return score;

  if (options.work.stableLabels && edges.length >= 8)
    return yield* scoreStableLoopLabelPairs(
      edges,
      points,
      routes,
      options,
      preparation,
      score,
    );

  for (let i = 0; i < edges.length; i++)
    for (let j = 0; j < i; j++) {
      yield;
      options.work.units++;
      const a = edges[i]!,
        b = edges[j]!;
      if (!edgeHasVisibleLabel(a) || !edgeHasVisibleLabel(b)) continue;
      const overlap = labelOverlap(
        points[i]!,
        preparation.sizes[i] ?? preparation.size(a, i),
        points[j]!,
        preparation.sizes[j] ?? preparation.size(b, j),
      );
      if (overlap) {
        score += 10_000 + overlap;
        if (
          a.routing?.loopDirectionDeg === undefined &&
          a.routing?.loopSweepDeg === undefined
        )
          routes[i]!.status = "unresolved";
        if (
          b.routing?.loopDirectionDeg === undefined &&
          b.routing?.loopSweepDeg === undefined
        )
          routes[j]!.status = "unresolved";
      }
    }
  return score;
}

function* scoreStableLoopLabelPairs(
  edges: GraphEdge[],
  points: { x: number; y: number }[],
  routes: LoopPlacement[],
  options: ResolvedEdgeRoutingOptions,
  preparation: LoopPreparation,
  score: number,
): Generator<void, number> {
  yield;
  const visible: number[] = [];
  for (let index = 0; index < edges.length; index++)
    if (edgeHasVisibleLabel(edges[index]!)) visible.push(index);

  let unitsSinceYield = 0,
    pairsSinceYield = 0,
    accounted = 0;
  for (let right = 0; right < visible.length; right++) {
    const i = visible[right]!;
    for (let left = 0; left < right; left++) {
      const j = visible[left]!;
      const ordinal = (i * (i - 1)) / 2 + j;
      let skipped = ordinal - accounted;
      while (skipped > 0) {
        if (unitsSinceYield === 4096) {
          yield;
          unitsSinceYield = pairsSinceYield = 0;
        }
        const charge = Math.min(skipped, 4096 - unitsSinceYield);
        options.work.units += charge;
        unitsSinceYield += charge;
        skipped -= charge;
      }
      if (pairsSinceYield === 64 || unitsSinceYield === 4096) {
        yield;
        unitsSinceYield = pairsSinceYield = 0;
      }
      options.work.units++;
      unitsSinceYield++;
      pairsSinceYield++;
      accounted = ordinal + 1;
      const a = edges[i]!,
        b = edges[j]!;
      const overlap = labelOverlap(
        points[i]!,
        preparation.sizes[i] ?? preparation.size(a, i),
        points[j]!,
        preparation.sizes[j] ?? preparation.size(b, j),
      );
      if (overlap) {
        score += 10_000 + overlap;
        if (
          a.routing?.loopDirectionDeg === undefined &&
          a.routing?.loopSweepDeg === undefined
        )
          routes[i]!.status = "unresolved";
        if (
          b.routing?.loopDirectionDeg === undefined &&
          b.routing?.loopSweepDeg === undefined
        )
          routes[j]!.status = "unresolved";
      }
    }
  }
  let remaining = (edges.length * (edges.length - 1)) / 2 - accounted;
  while (remaining > 0) {
    if (unitsSinceYield === 4096) {
      yield;
      unitsSinceYield = 0;
    }
    const charge = Math.min(remaining, 4096 - unitsSinceYield);
    options.work.units += charge;
    unitsSinceYield += charge;
    remaining -= charge;
  }
  return score;
}

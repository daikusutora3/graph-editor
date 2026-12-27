import type {
  EdgeLabelSize,
  ResolvedEdgeRoutingOptions,
} from "./edge-routing-shared";
import type { GraphNode } from "../graph/model";
import {
  nodeGeometryWidth,
  nodeGeometryHeight,
  nodeGeometryClearance,
  pillExtentTowards,
} from "../graph/node-size";

export function normalizeLoopStepSize(value?: number) {
  return Number.isFinite(value)
    ? Math.max(40, Math.min(180, Math.round(value!)))
    : 40;
}
export type LoopPlacement = {
  loopDirectionDeg: number;
  loopSweepDeg: number;
  loopStepSizePx?: number;
  status?: "ready" | "unresolved";
};

export function loopSamplePoints(
  source: GraphNode,
  directionDeg: number,
  options: ResolvedEdgeRoutingOptions,
) {
  const direction = ((directionDeg - 90) * Math.PI) / 180;
  const sweep = (options.loopSweepDeg * Math.PI) / 180;
  const radius = nodeGeometryClearance(source, options.nodeClearancePx) * 1.7;

  return Array.from({ length: 7 }, (_, index) => {
    const t = index / 6;
    const angle = direction - sweep / 2 + sweep * t;

    return {
      x: source.x + Math.cos(angle) * radius,
      y: source.y + Math.sin(angle) * radius,
    };
  });
}
export function normalizeDegrees(value: number) {
  return ((((value + 180) % 360) + 360) % 360) - 180;
}

export function loopLabelPoint(
  source: GraphNode,
  route: Pick<
    LoopPlacement,
    "loopDirectionDeg" | "loopSweepDeg" | "loopStepSizePx"
  >,
  bundleIndex = 0,
) {
  const direction = ((route.loopDirectionDeg - 90) * Math.PI) / 180;
  const radius =
    1.4 *
    normalizeLoopStepSize(route.loopStepSizePx) *
    (1 + bundleIndex / 3) *
    Math.cos((route.loopSweepDeg * Math.PI) / 360);
  return {
    x: source.x + Math.cos(direction) * radius,
    y: source.y + Math.sin(direction) * radius,
  };
}
export function labelTouchesSource(
  source: GraphNode,
  point: { x: number; y: number },
  size: EdgeLabelSize,
) {
  const halfHeight = nodeGeometryHeight(source) / 2;
  const a = Math.max(0, nodeGeometryWidth(source) / 2 - halfHeight);
  const dx = Math.max(0, Math.abs(point.x - source.x) - a - size.width / 2 - 4);
  const dy = Math.max(0, Math.abs(point.y - source.y) - size.height / 2 - 4);
  return Math.hypot(dx, dy) < halfHeight;
}

export type LoopExtent = (
  halfWidth: number,
  halfHeight: number,
  angle: number,
) => number;

// Reuse the same pill boundary across candidate directions until the node changes size.
export function createLoopExtent(): LoopExtent {
  let cachedWidth = NaN;
  let cachedHeight = NaN;
  const extents = new Map<number, number>();
  return (halfWidth, halfHeight, angle) => {
    if (halfWidth <= halfHeight) return halfHeight;
    if (halfWidth !== cachedWidth || halfHeight !== cachedHeight) {
      extents.clear();
      cachedWidth = halfWidth;
      cachedHeight = halfHeight;
    }
    const cached = extents.get(angle);
    if (cached !== undefined) return cached;
    const value = pillExtentTowards(
      halfWidth,
      halfHeight,
      Math.cos(angle),
      Math.sin(angle),
    );
    if (extents.size < 1024) extents.set(angle, value);
    return value;
  };
}

export function nativeLoopSamplePoints(
  source: GraphNode,
  route: LoopPlacement,
  extent: LoopExtent,
) {
  const angle = ((route.loopDirectionDeg - 90) * Math.PI) / 180,
    sweep = (route.loopSweepDeg * Math.PI) / 360;
  const radius = 1.4 * normalizeLoopStepSize(route.loopStepSizePx);
  const ray = (theta: number, r: number) => ({
    x: source.x + Math.cos(theta) * r,
    y: source.y + Math.sin(theta) * r,
  });
  const c1 = ray(angle - sweep, radius),
    c2 = ray(angle + sweep, radius);
  const start = ray(
    angle - sweep,
    extent(
      nodeGeometryWidth(source) / 2,
      nodeGeometryHeight(source) / 2,
      angle - sweep,
    ),
  );
  const end = ray(
    angle + sweep,
    extent(
      nodeGeometryWidth(source) / 2,
      nodeGeometryHeight(source) / 2,
      angle + sweep,
    ),
  );
  const mid = { x: (c1.x + c2.x) / 2, y: (c1.y + c2.y) / 2 };
  const points: { x: number; y: number }[] = [];
  for (const [a, c, b] of [
    [start, c1, mid],
    [mid, c2, end],
  ])
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        u = 1 - t;
      points.push({
        x: u * u * a!.x + 2 * u * t * c!.x + t * t * b!.x,
        y: u * u * a!.y + 2 * u * t * c!.y + t * t * b!.y,
      });
    }
  return points;
}

export function loopSampleBounds(samples: readonly { x: number; y: number }[]) {
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const { x, y } of samples) {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  }
  return { x1, y1, x2, y2 };
}

/** Each obstacle can contribute at most one collision to a loop's score. */
export function loopHitsNode(
  samples: readonly { x: number; y: number }[],
  node: GraphNode,
  baseClearance: number,
  bounds?: ReturnType<typeof loopSampleBounds>,
) {
  const clearance = nodeGeometryClearance(node, baseClearance);
  if (
    bounds &&
    (bounds.y1 - node.y >= clearance || node.y - bounds.y2 >= clearance)
  )
    return false;
  const halfSpan = Math.max(
    0,
    (nodeGeometryWidth(node) - nodeGeometryHeight(node)) / 2,
  );
  // Keep the same order of subtraction as the point test at strict boundaries.
  if (
    bounds &&
    (bounds.x1 - node.x - halfSpan >= clearance ||
      node.x - bounds.x2 - halfSpan >= clearance)
  )
    return false;
  // If every point is over the straight part of a wide node, either vertical
  // extremum inside the clearance is already a witness.
  if (
    bounds &&
    bounds.x2 - node.x <= halfSpan &&
    node.x - bounds.x1 <= halfSpan &&
    (Math.abs(bounds.y1 - node.y) < clearance ||
      Math.abs(bounds.y2 - node.y) < clearance)
  )
    return true;
  for (const point of samples) {
    const dy = Math.abs(point.y - node.y);
    if (!(dy < clearance)) continue;
    const dx = Math.max(0, Math.abs(point.x - node.x) - halfSpan);
    if (dx === 0 || (dx < clearance && Math.hypot(dx, dy) < clearance))
      return true;
  }
  return false;
}

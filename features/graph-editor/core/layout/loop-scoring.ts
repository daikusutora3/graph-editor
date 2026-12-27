import {
  type ResolvedEdgeRoutingOptions,
  type RoutingWork,
  type EdgeLabelSize,
  edgeLabelSize,
  EDGE_PAIR_SCORING_WORK_LIMIT,
  edgeLabelOverlapArea,
  edgeHasVisibleLabel,
} from "./edge-routing-shared";
import { hasLoopOverride } from "../graph/edge-routing-overrides";
import type { EdgeCurvePoint } from "./edge-route-geometry";
import { scoreRustLoopObstacles } from "../../compute/wasm-routing";
import type { GraphNode, GraphEdge, EdgeId } from "../graph/model";
import { nodeGeometryWidth, nodeGeometryHeight } from "../graph/node-size";
import {
  normalizeLoopStepSize,
  type LoopExtent,
  type LoopPlacement,
  normalizeDegrees,
  loopLabelPoint,
  labelTouchesSource,
  loopHitsNode,
  nativeLoopSamplePoints,
} from "./loop-geometry";

const LOOP_CLEARANCE_PX = 30;

export function* sizeLoopPlacements(
  source: GraphNode,
  automatic: GraphEdge[],
  fixedEdges: GraphEdge[],
  layout: Map<EdgeId, LoopPlacement>,
  options: ResolvedEdgeRoutingOptions,
  extent: LoopExtent,
): Generator<void> {
  let minimumGap = 360,
    diagonal = 0;
  const angles: number[] = [];
  for (const [index, edge] of automatic.entries()) {
    if (index % 64 === 0) yield;
    options.work.units++;
    if (edgeHasVisibleLabel(edge)) {
      const size = edgeLabelSize(edge, options.work);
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
  for (const edge of automatic) {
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
        (extent(halfWidth, nodeGeometryHeight(source) / 2, angle) + 6) / 1.4,
      );
    }
    route.loopStepSizePx = Number.isFinite(step)
      ? normalizeLoopStepSize(Math.ceil(step))
      : 180;
    if (step > 180) route.status = "unresolved";
    const size = edgeLabelSize(edge, options.work);
    while (
      edgeHasVisibleLabel(edge) &&
      labelTouchesSource(source, loopLabelPoint(source, route), size) &&
      route.loopStepSizePx < 180
    ) {
      yield;
      options.work.units++;
      route.loopStepSizePx = Math.min(180, route.loopStepSizePx + 4);
    }
    for (const other of fixedEdges) {
      yield;
      options.work.units++;
      if (!edgeHasVisibleLabel(edge) || !edgeHasVisibleLabel(other)) continue;
      const fixed = layout.get(other.id)!;
      while (
        edgeLabelOverlapArea(
          loopLabelPoint(source, route),
          size,
          loopLabelPoint(source, fixed),
          edgeLabelSize(other, options.work),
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
  extent: LoopExtent,
): Generator<void, number> {
  const points: EdgeCurvePoint[] = [];
  const routes = edges.map((edge) => layout.get(edge.id)!);
  const bundles = new Map<string, number>();
  let score = 0;
  for (const [edgeIndex, edge] of edges.entries()) {
    yield;
    const route = routes[edgeIndex]!;
    const key = `${route.loopDirectionDeg}:${route.loopSweepDeg}`;
    const bundle = bundles.get(key) ?? 0;
    bundles.set(key, bundle + 1);
    const point = loopLabelPoint(source, route, bundle);
    points.push(point);
    let collisions = route.status === "unresolved" ? 1 : 0;
    if (!hasLoopOverride(edge.routing)) {
      score +=
        (normalizeLoopStepSize(route.loopStepSizePx) - 40) * 0.1 +
        Math.abs(
          normalizeDegrees(route.loopDirectionDeg - options.loopDirectionDeg),
        ) *
          0.001;
      if (
        edgeHasVisibleLabel(edge) &&
        labelTouchesSource(source, point, edgeLabelSize(edge, options.work))
      )
        collisions++;
      if (nodes.length > 0) {
        const samples = nativeLoopSamplePoints(source, route, extent);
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
  if (edges.length * edges.length > EDGE_PAIR_SCORING_WORK_LIMIT) return score;

  function readLabel(index: number): LoopLabel {
    const edge = edges[index]!;
    return {
      index,
      edge,
      route: routes[index]!,
      point: points[index]!,
      size: edgeLabelSize(edge, options.work),
    };
  }

  if (options.work.stableLabels && edges.length >= 8)
    return yield* scoreStableLoopLabelPairs(
      edges,
      options.work,
      readLabel,
      score,
    );

  // On mutable inputs a label may appear or disappear during any yield.
  for (let i = 0; i < edges.length; i++)
    for (let j = 0; j < i; j++) {
      yield;
      options.work.units++;
      if (edgeHasVisibleLabel(edges[i]!) && edgeHasVisibleLabel(edges[j]!))
        score += loopLabelPenalty(readLabel(i), readLabel(j));
    }
  return score;
}

type LoopLabel = {
  index: number;
  edge: GraphEdge;
  route: LoopPlacement;
  point: EdgeCurvePoint;
  size: EdgeLabelSize;
};

function loopLabelPenalty(a: LoopLabel, b: LoopLabel) {
  const overlap = edgeLabelOverlapArea(a.point, a.size, b.point, b.size);
  if (!overlap) return 0;
  if (!hasLoopOverride(a.edge.routing)) a.route.status = "unresolved";
  if (!hasLoopOverride(b.edge.routing)) b.route.status = "unresolved";
  return 10_000 + overlap;
}

function* scoreStableLoopLabelPairs(
  edges: GraphEdge[],
  work: RoutingWork,
  readLabel: (index: number) => LoopLabel,
  score: number,
): Generator<void, number> {
  yield;
  const visible: LoopLabel[] = [];
  for (let index = 0; index < edges.length; index++)
    if (edgeHasVisibleLabel(edges[index]!)) visible.push(readLabel(index));

  let unitsSinceYield = 0,
    pairsSinceYield = 0,
    accounted = 0;
  for (let right = 0; right < visible.length; right++) {
    const a = visible[right]!;
    for (let left = 0; left < right; left++) {
      const b = visible[left]!;
      const ordinal = (a.index * (a.index - 1)) / 2 + b.index;
      let skipped = ordinal - accounted;
      while (skipped > 0) {
        if (unitsSinceYield === 4096) {
          yield;
          unitsSinceYield = pairsSinceYield = 0;
        }
        const charge = Math.min(skipped, 4096 - unitsSinceYield);
        work.units += charge;
        unitsSinceYield += charge;
        skipped -= charge;
      }
      if (pairsSinceYield === 64 || unitsSinceYield === 4096) {
        yield;
        unitsSinceYield = pairsSinceYield = 0;
      }
      work.units++;
      unitsSinceYield++;
      pairsSinceYield++;
      accounted = ordinal + 1;
      score += loopLabelPenalty(a, b);
    }
  }
  let remaining = (edges.length * (edges.length - 1)) / 2 - accounted;
  while (remaining > 0) {
    if (unitsSinceYield === 4096) {
      yield;
      unitsSinceYield = 0;
    }
    const charge = Math.min(remaining, 4096 - unitsSinceYield);
    work.units += charge;
    unitsSinceYield += charge;
    remaining -= charge;
  }
  return score;
}

import { clamp } from "../graph/graph-utils";
import type { EdgeId, GraphEdge, GraphNode, NodeId } from "../graph/model";
import {
  reverseEdgeCurve,
  type EdgeCurveGeometry,
  type EdgeCurvePoint,
} from "./edge-route-geometry";
import { estimateLabelWidth } from "../graph/node-size";

export type EdgeRoutingMeta = EdgeCurveGeometry & {
  status?: "ready" | "pending" | "unresolved";
  bowPx: number;
  duplicate: boolean;
  loopDirectionDeg: number;
  loopSweepDeg: number;

  loopStepSizePx?: number;
};

export type EdgeRoutes = ReadonlyMap<EdgeId, EdgeRoutingMeta>;

export function routedEdgeGeometry(
  edge: GraphEdge,
  nodesById: ReadonlyMap<NodeId, GraphNode>,
  routes: EdgeRoutes,
) {
  if (edge.source === edge.target) return null;
  const curve = routes.get(edge.id);
  if (!curve) return null;
  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);
  return source && target ? { source, target, curve } : null;
}

export type EdgeRoutingMode = "simple" | "parallel" | "quality";

export type EdgeRoutingOptions = {
  mode?: EdgeRoutingMode;
  previousMeta?: EdgeRoutes;
  rerouteEdgeIds?: ReadonlySet<EdgeId> | null;
};

export const EDGE_PAIR_SCORING_WORK_LIMIT = 4_000_000;

export type EdgeLabelSize = { width: number; height: number };

export type RoutingWork = {
  units: number;
  /** End of the current synchronous call, if it has a fixed work budget. */
  yieldAt?: number;
  pending?: Set<EdgeId>;
  samples: Map<string, EdgeCurvePoint[]>;
  labelAnchors?: Map<
    EdgeId,
    { curve: EdgeCurveGeometry; point: EdgeCurvePoint }
  >;
  labelSizes?: Map<EdgeId, EdgeLabelSize>;

  stableLabels?: true;
  /** Node geometry belongs to this task and cannot change between yields. */
  stableNodes?: true;
};
export type ResolvedEdgeRoutingOptions = {
  avoidNodes: boolean;
  work: RoutingWork;
  candidateBowPx: readonly number[];
  duplicateBowPx: number;
  loopDirectionDeg: number;
  loopDirectionStepDeg: number;
  loopSweepDeg: number;
  loopSweepStepDeg: number;
  maxLoopSweepDeg: number;
  nodeClearancePx: number;
  previousMeta: EdgeRoutes;

  retainedMeta?: EdgeRoutes;

  previousRoute?: EdgeRoutingMeta;
  rerouteEdgeIds: ReadonlySet<EdgeId> | null;
  separateParallelEdges: boolean;
  variant: number;
};
export function canonicalPreviousBow(
  edge: GraphEdge,
  previousMeta: EdgeRoutes,
) {
  const bowPx = previousMeta.get(edge.id)?.bowPx ?? 0;

  return edge.source <= edge.target ? bowPx : -bowPx;
}
export function edgeHasVisibleLabel(edge: GraphEdge) {
  return Boolean(edge.label || edge.weight);
}
function edgeLabelText(edge: GraphEdge) {
  return edge.label ?? edge.weight ?? "";
}
export function edgeLabelSize(edge: GraphEdge, work?: RoutingWork) {
  const cached = work?.labelSizes?.get(edge.id);
  if (cached) return cached;
  const size = {
    width: estimateLabelWidth(edgeLabelText(edge), 12) + 10,
    height: 26,
  };
  work?.labelSizes?.set(edge.id, size);
  return size;
}
export function edgeLabelOverlapArea(
  a: EdgeCurvePoint,
  aSize: EdgeLabelSize,
  b: EdgeCurvePoint,
  bSize: EdgeLabelSize,
) {
  const x = (aSize.width + bSize.width) / 2 + 2 - Math.abs(a.x - b.x);
  const y = (aSize.height + bSize.height) / 2 + 2 - Math.abs(a.y - b.y);
  return x > 0 && y > 0 ? x * y : 0;
}
export function representativeBow(curve: EdgeCurveGeometry) {
  if (curve.controlPointDistancesPx.length === 0) {
    return 0;
  }

  return Math.round(
    curve.controlPointDistancesPx.reduce(
      (total, distance) => total + distance,
      0,
    ) / curve.controlPointDistancesPx.length,
  );
}

export function clampCurveDistances(
  curve: EdgeCurveGeometry,
  minimum: number,
  maximum: number,
): EdgeCurveGeometry {
  return {
    ...curve,
    controlPointDistancesPx: curve.controlPointDistancesPx.map((distance) =>
      Math.round(clamp(distance, minimum, maximum)),
    ),
  };
}

export function orientCanonicalCurve(
  edge: GraphEdge,
  canonicalCurve: EdgeCurveGeometry,
) {
  return edge.source <= edge.target
    ? canonicalCurve
    : reverseEdgeCurve(canonicalCurve);
}

export function canonicalRoutingEdge(edge: GraphEdge): GraphEdge {
  if (edge.source <= edge.target) {
    return edge;
  }

  return {
    ...edge,
    source: edge.target,
    target: edge.source,
  };
}

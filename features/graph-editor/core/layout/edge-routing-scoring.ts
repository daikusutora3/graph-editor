import { nodeGeometryClearance } from "../graph/node-size";
import { curveNodeBounds, outsideCurveBounds } from "./edge-routing-collisions";
import {
  scoreRustCurveLabelOverlap,
  scoreRustCurveNodeAndShape,
  type RoutingLabelObstacle,
} from "../../compute/wasm-routing";
import {
  EDGE_PAIR_SCORING_WORK_LIMIT,
  representativeBow,
  type EdgeRoutingMeta,
  edgeHasVisibleLabel,
  edgeLabelSize,
  edgeLabelOverlapArea,
  type ResolvedEdgeRoutingOptions,
} from "./edge-routing-shared";

import type { GraphEdge, GraphNode, EdgeId, NodeId } from "../graph/model";
import {
  approximateCurveLength,
  edgeCurveMidpoint,
  createCurveNodeDistance,
  type EdgeCurveGeometry,
  singleBowCurve,
} from "./edge-route-geometry";

const PRUNE_MARGIN_PX = 120;
const STRAIGHT_CURVE: EdgeCurveGeometry = {
  controlPointDistancesPx: [0],
  controlPointWeights: [0.5],
};
const NODE_COLLISION_SCORE = 1_000_000;
const NODE_PENETRATION_SCORE = 1_000;
const EXTRA_LENGTH_SCORE = 0.2;
export function scoreCurveNodeAndShape(
  curve: EdgeCurveGeometry,
  source: GraphNode,
  target: GraphNode,
  edge: GraphEdge,
  nodes: GraphNode[],
  options: ResolvedEdgeRoutingOptions,
) {
  const rustScore = scoreRustCurveNodeAndShape(
    curve,
    source,
    target,
    edge,
    nodes,
    options.nodeClearancePx,
  );
  if (rustScore) {
    options.work.units += rustScore.units;
    return { collisions: rustScore.collisions, score: rustScore.score };
  }
  const distanceToNode = createCurveNodeDistance(source, target, curve);
  let collisionCount = 0;
  let penetrationScore = 0;
  const bounds = curveNodeBounds(
    source,
    target,
    curve,
    options.nodeClearancePx,
    PRUNE_MARGIN_PX,
  );

  for (const node of nodes) {
    if (node.id === edge.source || node.id === edge.target) {
      continue;
    }

    if (outsideCurveBounds(node, bounds)) continue;

    options.work.units++;
    const clearance = nodeGeometryClearance(node, options.nodeClearancePx);
    const overlap = Math.max(0, clearance - distanceToNode(node, clearance));

    if (overlap > 0) {
      collisionCount += 1;
      penetrationScore += overlap * overlap;
    }
  }

  const directLength = Math.hypot(target.x - source.x, target.y - source.y);
  const extraLength = Math.max(
    0,
    approximateCurveLength(source, target, curve) - directLength,
  );

  return {
    collisions: collisionCount,
    score:
      collisionCount * NODE_COLLISION_SCORE +
      penetrationScore * NODE_PENETRATION_SCORE +
      extraLength * EXTRA_LENGTH_SCORE +
      bounds.maximumOffset * 0.03 +
      curve.controlPointWeights.length * 0.4 +
      scoreCurveZigzag(curve),
  };
}
function routeForEdge(
  edge: GraphEdge,
  options: ResolvedEdgeRoutingOptions,
  resolvedMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
): EdgeCurveGeometry {
  if (edge.routing?.bowPx !== undefined)
    return singleBowCurve(edge.routing.bowPx, edge.routing.bowT);
  return (
    resolvedMeta.get(edge.id) ??
    options.retainedMeta?.get(edge.id) ??
    STRAIGHT_CURVE
  );
}

export function scoreCurveLabelOverlap(
  edge: GraphEdge,
  edges: GraphEdge[],
  nodesById: Map<NodeId, GraphNode>,
  curve: EdgeCurveGeometry,
  options: ResolvedEdgeRoutingOptions,
  resolvedMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
  includeParallelLabels = false,
) {
  if (
    !edgeHasVisibleLabel(edge) ||
    edges.length * edges.length > EDGE_PAIR_SCORING_WORK_LIMIT
  ) {
    return 0;
  }

  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);

  if (!source || !target) {
    return 0;
  }

  const size = edgeLabelSize(edge, options.work);
  const labels: RoutingLabelObstacle[] = [];

  for (const otherEdge of edges) {
    if (
      otherEdge.id === edge.id ||
      otherEdge.source === otherEdge.target ||
      (!includeParallelLabels &&
        ((otherEdge.source === edge.source &&
          otherEdge.target === edge.target) ||
          (otherEdge.source === edge.target &&
            otherEdge.target === edge.source))) ||
      !edgeHasVisibleLabel(otherEdge)
    ) {
      continue;
    }

    const otherSource = nodesById.get(otherEdge.source);
    const otherTarget = nodesById.get(otherEdge.target);

    if (!otherSource || !otherTarget) {
      continue;
    }

    const otherCurve = routeForEdge(otherEdge, options, resolvedMeta);
    const cached = options.work.labelAnchors?.get(otherEdge.id);
    const otherAnchor =
      cached?.curve === otherCurve
        ? cached.point
        : edgeCurveMidpoint(otherSource, otherTarget, otherCurve);
    if (cached?.curve !== otherCurve)
      options.work.labelAnchors?.set(otherEdge.id, {
        curve: otherCurve,
        point: otherAnchor,
      });
    options.work.units++;
    const otherSize = edgeLabelSize(otherEdge, options.work);
    labels.push({ anchor: otherAnchor, size: otherSize });
  }
  if (labels.length === 0) return 0;

  const rustScore =
    curve.controlPointWeights.length >= 3 && labels.length <= 64
      ? scoreRustCurveLabelOverlap(curve, source, target, size, labels)
      : null;
  if (rustScore !== null) return rustScore;
  const anchor = edgeCurveMidpoint(source, target, curve);
  let score = 0;
  for (const { anchor: otherAnchor, size: otherSize } of labels) {
    const overlap = edgeLabelOverlapArea(anchor, size, otherAnchor, otherSize);
    if (overlap) score += 10_000 + overlap * 1.4;
  }

  return score;
}
function scoreCurveZigzag(curve: EdgeCurveGeometry) {
  let score = 0;

  for (
    let index = 1;
    index < curve.controlPointDistancesPx.length;
    index += 1
  ) {
    const previous = curve.controlPointDistancesPx[index - 1] ?? 0;
    const current = curve.controlPointDistancesPx[index] ?? 0;

    if (Math.sign(previous) !== Math.sign(current)) {
      score += Math.abs(previous - current) * 2;
    }
  }

  return score;
}
export function compareCurvePreference(
  a: EdgeCurveGeometry,
  b: EdgeCurveGeometry,
  variant: number,
) {
  const aOffset = representativeBow(a);
  const bOffset = representativeBow(b);
  const sign = Math.abs(Math.trunc(variant) % 2) === 1 ? -1 : 1;

  return (
    a.controlPointWeights.length - b.controlPointWeights.length ||
    Math.abs(aOffset) - Math.abs(bOffset) ||
    (aOffset - bOffset) * sign
  );
}

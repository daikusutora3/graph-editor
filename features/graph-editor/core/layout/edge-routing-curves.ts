import { MAX_BOW_PX } from "../graph/edge-routing-overrides";
import {
  type ResolvedEdgeRoutingOptions,
  type EdgeRoutingMeta,
  clampCurveDistances,
} from "./edge-routing-shared";
import {
  projectRustEdgeObstacles,
  type ProjectedObstacleCluster,
} from "../../compute/wasm-routing";
import { clamp } from "../graph/graph-utils";
import {
  compareCurvePreference,
  scoreCurveNodeAndShape,
  scoreCurveLabelOverlap,
} from "./edge-routing-scoring";
import type { EdgeId, GraphEdge, GraphNode, NodeId } from "../graph/model";
import {
  curveThroughChordOffset,
  singleBowCurve,
  type EdgeCurveGeometry,
} from "./edge-route-geometry";
import {
  nodeGeometryWidth,
  nodeGeometryHeight,
  nodeGeometryClearance,
  pillExtentTowards,
} from "../graph/node-size";

export function* chooseEdgeCurve(
  edge: GraphEdge,
  edges: GraphEdge[],
  nodes: GraphNode[],
  nodesById: Map<NodeId, GraphNode>,
  options: ResolvedEdgeRoutingOptions,
  resolvedMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
): Generator<void, EdgeCurveGeometry> {
  if (edge.routing?.bowPx !== undefined)
    return singleBowCurve(edge.routing.bowPx, edge.routing.bowT);
  const simpleCurve = singleBowCurve(0);

  if (!options.avoidNodes || edge.source === edge.target) {
    return simpleCurve;
  }

  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);

  if (!source || !target) {
    return simpleCurve;
  }

  yield;
  const straightEvaluation = scoreCurveNodeAndShape(
    simpleCurve,
    source,
    target,
    edge,
    nodes,
    options,
  );
  if (
    straightEvaluation.collisions === 0 &&
    scoreCurveLabelOverlap(
      edge,
      edges,
      nodesById,
      simpleCurve,
      options,
      resolvedMeta,
    ) === 0
  )
    return simpleCurve;

  const obstacles = projectedEdgeObstacles(
    edge,
    source,
    target,
    nodes,
    options.nodeClearancePx,
  );

  const candidates = edgeBowCandidates(0, options.candidateBowPx)
    .slice(1)
    .map((bowPx) => singleBowCurve(bowPx));

  if (obstacles.length > 0) {
    candidates.push(
      ...createObstacleAvoidingCurves(source, target, obstacles, 1),
      ...createObstacleAvoidingCurves(source, target, obstacles, -1),
    );
  }
  for (let index = 0; index < candidates.length; index++)
    candidates[index] = clampCurveDistances(
      candidates[index]!,
      -MAX_BOW_PX,
      MAX_BOW_PX,
    );
  const evaluated: {
    curve: EdgeCurveGeometry;
    collisions: number;
    score: number;
  }[] = [{ curve: simpleCurve, ...straightEvaluation }];
  let minimumCollisions = straightEvaluation.collisions;
  let best = simpleCurve;
  let bestScore = straightEvaluation.score;
  for (const candidate of candidates) {
    yield;
    const evaluation = scoreCurveNodeAndShape(
      candidate,
      source,
      target,
      edge,
      nodes,
      options,
    );
    evaluated.push({ curve: candidate, ...evaluation });
    if (
      evaluation.collisions < minimumCollisions ||
      (evaluation.collisions === minimumCollisions &&
        evaluation.score < bestScore)
    ) {
      minimumCollisions = evaluation.collisions;
      best = candidate;
      bestScore = evaluation.score;
    }
    if (
      candidate.controlPointDistancesPx.every((d) => d === 0) &&
      evaluation.collisions === 0 &&
      scoreCurveLabelOverlap(
        edge,
        edges,
        nodesById,
        candidate,
        options,
        resolvedMeta,
      ) === 0
    )
      return candidate;
  }

  bestScore = Infinity;
  for (const evaluation of evaluated) {
    if (evaluation.collisions !== minimumCollisions) continue;
    yield;
    const score =
      evaluation.score +
      scoreCurveLabelOverlap(
        edge,
        edges,
        nodesById,
        evaluation.curve,
        options,
        resolvedMeta,
      );
    if (
      score < bestScore ||
      (score === bestScore &&
        compareCurvePreference(evaluation.curve, best, options.variant) < 0)
    ) {
      best = evaluation.curve;
      bestScore = score;
    }
  }

  return clampCurveDistances(best, -MAX_BOW_PX, MAX_BOW_PX);
}

export function projectedEdgeObstacles(
  edge: GraphEdge,
  source: GraphNode,
  target: GraphNode,
  nodes: GraphNode[],
  baseClearancePx: number,
) {
  const rust = projectRustEdgeObstacles(
    edge,
    source,
    target,
    nodes,
    baseClearancePx,
  );
  if (rust !== null) return rust;
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy);

  if (length === 0) {
    return [];
  }

  const unitX = dx / length;
  const unitY = dy / length;
  const normalX = -unitY;
  const normalY = unitX;
  const obstacles = nodes
    .filter((node) => node.id !== edge.source && node.id !== edge.target)
    .map((node) => {
      const relativeX = node.x - source.x;
      const relativeY = node.y - source.y;

      const halfWidth = nodeGeometryWidth(node) / 2;
      const halfHeight = nodeGeometryHeight(node) / 2;
      const acrossExtra =
        pillExtentTowards(halfWidth, halfHeight, normalX, normalY) - halfHeight;
      const alongExtra =
        pillExtentTowards(halfWidth, halfHeight, unitX, unitY) - halfHeight;
      const clearancePx =
        nodeGeometryClearance(node, baseClearancePx) + acrossExtra;
      const extentWeight = Math.min(
        0.22,
        (nodeGeometryClearance(node, baseClearancePx) + alongExtra) / length,
      );

      return {
        endWeight: clamp(
          (relativeX * unitX + relativeY * unitY) / length + extentWeight,
          0.08,
          0.92,
        ),
        negativeDistancePx:
          relativeX * normalX + relativeY * normalY - clearancePx,
        positiveDistancePx:
          relativeX * normalX + relativeY * normalY + clearancePx,
        startWeight: clamp(
          (relativeX * unitX + relativeY * unitY) / length - extentWeight,
          0.08,
          0.92,
        ),
        perpendicularDistance: Math.abs(
          relativeX * normalX + relativeY * normalY,
        ),
        clearancePx,
      };
    })
    .filter(
      (obstacle) =>
        obstacle.startWeight < obstacle.endWeight &&
        obstacle.perpendicularDistance < obstacle.clearancePx * 1.8,
    )
    .toSorted((a, b) => a.startWeight - b.startWeight);
  const clusters: ProjectedObstacleCluster[] = [];

  for (const obstacle of obstacles) {
    const previous = clusters.at(-1);

    if (previous && obstacle.startWeight <= previous.endWeight + 0.06) {
      previous.endWeight = Math.max(previous.endWeight, obstacle.endWeight);
      previous.positiveDistancePx = Math.max(
        previous.positiveDistancePx,
        obstacle.positiveDistancePx,
      );
      previous.negativeDistancePx = Math.min(
        previous.negativeDistancePx,
        obstacle.negativeDistancePx,
      );
      continue;
    }

    clusters.push({
      endWeight: obstacle.endWeight,
      negativeDistancePx: obstacle.negativeDistancePx,
      positiveDistancePx: obstacle.positiveDistancePx,
      startWeight: obstacle.startWeight,
    });
  }

  if (clusters.length <= 2) {
    return clusters;
  }

  return [
    {
      startWeight: clusters[0]?.startWeight ?? 0.2,
      endWeight: clusters.at(-1)?.endWeight ?? 0.8,
      positiveDistancePx: Math.max(
        ...clusters.map((cluster) => cluster.positiveDistancePx),
      ),
      negativeDistancePx: Math.min(
        ...clusters.map((cluster) => cluster.negativeDistancePx),
      ),
    },
  ];
}

function createObstacleAvoidingCurves(
  source: GraphNode,
  target: GraphNode,
  obstacles: ProjectedObstacleCluster[],
  side: 1 | -1,
): EdgeCurveGeometry[] {
  const p0 = { x: source.x, y: source.y };
  const p2 = { x: target.x, y: target.y };
  const offsetOf = (obstacle: ProjectedObstacleCluster) =>
    side > 0 ? obstacle.positiveDistancePx : obstacle.negativeDistancePx;
  const centerOf = (obstacle: ProjectedObstacleCluster) =>
    (obstacle.startWeight + obstacle.endWeight) / 2;
  const curves = obstacles.map((obstacle) =>
    curveThroughChordOffset(p0, p2, centerOf(obstacle), offsetOf(obstacle)),
  );

  if (obstacles.length > 1) {
    const strictest = obstacles.reduce((best, obstacle) =>
      Math.abs(offsetOf(obstacle)) > Math.abs(offsetOf(best)) ? obstacle : best,
    );
    curves.push(
      curveThroughChordOffset(p0, p2, 0.5, offsetOf(strictest)),
      curveThroughChordOffset(
        p0,
        p2,
        centerOf(strictest),
        offsetOf(strictest) * 1.25,
      ),
    );
  }

  return curves;
}

function edgeBowCandidates(baseBowPx: number, offsets: readonly number[]) {
  const candidates = new Set<number>([baseBowPx]);

  for (const offset of offsets) {
    candidates.add(baseBowPx + offset);
  }

  return [...candidates];
}

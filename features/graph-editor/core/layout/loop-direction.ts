import type { ResolvedEdgeRoutingOptions } from "./edge-routing-shared";
import { scoreRustLoopObstacles } from "../../compute/wasm-routing";
import type { GraphNode } from "../graph/model";
import {
  nodeGeometryHeight,
  nodeGeometryClearance,
  NODE_SIZE_PX,
} from "../graph/node-size";
import { loopSamplePoints, normalizeDegrees } from "./loop-geometry";

export function* createLoopDirectionTask(
  source: GraphNode,
  nodes: GraphNode[],
  options: ResolvedEdgeRoutingOptions,
): Generator<void, number> {
  if (!options.avoidNodes) {
    return options.loopDirectionDeg;
  }

  const nearbyNodes = yield* loopObstacleNodes(source, nodes, options);
  if (nearbyNodes.length === 0) return Math.round(options.loopDirectionDeg);
  const candidates = loopDirectionCandidates(options);
  let best = candidates[0] ?? options.loopDirectionDeg;
  let bestScore = yield* scoreLoopDirectionTask(
    best,
    source,
    nearbyNodes,
    options,
  );

  for (const candidate of candidates.slice(1)) {
    yield;
    const score = yield* scoreLoopDirectionTask(
      candidate,
      source,
      nearbyNodes,
      options,
    );

    if (
      score < bestScore ||
      (score === bestScore &&
        Math.abs(candidate - options.loopDirectionDeg) <
          Math.abs(best - options.loopDirectionDeg))
    ) {
      best = candidate;
      bestScore = score;
    }
  }

  return best;
}

function* loopObstacleNodes(
  source: GraphNode,
  nodes: GraphNode[],
  options: ResolvedEdgeRoutingOptions,
) {
  const radius = nodeGeometryClearance(source, options.nodeClearancePx) * 1.7;

  const slack =
    Number.EPSILON *
    Math.max(1, Math.abs(source.x), Math.abs(source.y), radius) *
    8;

  const nearby: GraphNode[] = [];
  for (const [index, node] of nodes.entries()) {
    if (index % 64 === 0) yield;
    options.work.units++;
    if (node.id === source.id) continue;
    const dx = node.x - source.x;
    const dy = node.y - source.y;
    const clearance = nodeGeometryClearance(node, options.nodeClearancePx);
    const outer = radius + clearance + slack;
    const inner = Math.max(0, radius - clearance - slack);
    const outerSquared = outer * outer;
    const innerSquared = inner * inner;
    const squaredDistance = dx * dx + dy * dy;
    if (squaredDistance <= outerSquared && squaredDistance >= innerSquared)
      nearby.push(node);
  }
  return nearby;
}
export function loopDirectionCandidates(options: ResolvedEdgeRoutingOptions) {
  return Array.from({ length: 24 }, (_, index) =>
    Math.round(options.loopDirectionDeg + index * 15),
  );
}
export function* scoreLoopDirectionTask(
  directionDeg: number,
  source: GraphNode,
  nodes: GraphNode[],
  options: ResolvedEdgeRoutingOptions,
): Generator<void, number> {
  const loopPoints = loopSamplePoints(source, directionDeg, options);
  const slack =
    Number.EPSILON * Math.max(1, Math.abs(source.x), Math.abs(source.y)) * 8;
  const reach = options.nodeClearancePx + slack;
  const minX = Math.min(...loopPoints.map((point) => point.x)) - reach;
  const maxX = Math.max(...loopPoints.map((point) => point.x)) + reach;
  const minY = Math.min(...loopPoints.map((point) => point.y)) - reach;
  const maxY = Math.max(...loopPoints.map((point) => point.y)) + reach;
  let score =
    Math.abs(normalizeDegrees(directionDeg - options.loopDirectionDeg)) * 0.01;
  let rustScores: Float64Array | null = null;
  for (const [index, node] of nodes.entries()) {
    if (index % 32 === 0) {
      yield;
      if (index === 0)
        rustScores = scoreRustLoopObstacles(
          nodes,
          loopPoints,
          options.nodeClearancePx,
          { x1: minX, y1: minY, x2: maxX, y2: maxY },
          false,
        );
    }
    if (node.id === source.id) continue;
    if (rustScores) {
      const resultIndex = index * 3;
      options.work.units += rustScores[resultIndex + 1]!;
      score += rustScores[resultIndex]!;
      continue;
    }
    options.work.units++;
    const extra = Math.max(0, (nodeGeometryHeight(node) - NODE_SIZE_PX) / 2);
    if (
      node.x + extra < minX ||
      node.x - extra > maxX ||
      node.y + extra < minY ||
      node.y - extra > maxY
    )
      continue;

    let distance = Infinity;
    for (const point of loopPoints) {
      options.work.units++;
      distance = Math.min(
        distance,
        Math.hypot(node.x - point.x, node.y - point.y),
      );
    }
    const overlap = Math.max(
      0,
      nodeGeometryClearance(node, options.nodeClearancePx) - distance,
    );
    score += overlap * overlap;
  }

  return score;
}

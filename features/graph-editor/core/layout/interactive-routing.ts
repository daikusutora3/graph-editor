import {
  canRustBatchInteractiveReroutes,
  canRustSelectInteractiveRoute,
  createRustInteractiveRerouteBatch,
  type InteractiveRoutingCandidate,
} from "../../compute/wasm-interactive-routing";
import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../graph/model";
import {
  nodeGeometryWidth,
  nodeGeometryHeight,
  nodeGeometryClearance,
  NODE_SIZE_PX,
} from "../graph/node-size";
import { createCurveNodeDistance } from "./edge-route-geometry";
import type { EdgeRoutingMeta } from "./edge-routing";

type Bounds = { x1: number; x2: number; y1: number; y2: number };

function movedObstacle(node: GraphNode) {
  const measuredWidth = nodeGeometryWidth(node);
  const measuredHeight = nodeGeometryHeight(node);
  const span = Math.max(0, (measuredWidth - measuredHeight) / 2);
  const extra = Math.max(0, (measuredHeight - NODE_SIZE_PX) / 2);
  return {
    id: node.id,
    label: node.label,
    order: node.order,
    x: node.x,
    y: node.y,
    measuredWidth,
    measuredHeight,
    x1: node.x - span - extra,
    x2: node.x + span + extra,
    y1: node.y - extra,
    y2: node.y + extra,
  };
}

function outside(a: Bounds, b: Bounds) {
  return a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2;
}

export function* interactiveRerouteEdgeIdsTask(
  model: GraphModel,
  previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
  movedNodeIds: ReadonlySet<NodeId>,
): Generator<void, Set<EdgeId> | null> {
  if (previousMeta.size === 0 || movedNodeIds.size === 0) {
    return null;
  }

  const nodesById = new Map<NodeId, GraphNode>();
  const movedNodes: ReturnType<typeof movedObstacle>[] = [];
  const bounds: Bounds = {
    x1: Infinity,
    x2: -Infinity,
    y1: Infinity,
    y2: -Infinity,
  };
  for (const [index, node] of model.nodes.entries()) {
    if (index % 64 === 0) yield;
    nodesById.set(node.id, node);
    if (!movedNodeIds.has(node.id)) continue;
    const obstacle = movedObstacle(node);
    movedNodes.push(obstacle);
    bounds.x1 = Math.min(bounds.x1, obstacle.x1);
    bounds.x2 = Math.max(bounds.x2, obstacle.x2);
    bounds.y1 = Math.min(bounds.y1, obstacle.y1);
    bounds.y2 = Math.max(bounds.y2, obstacle.y2);
  }
  const reroute = new Set<EdgeId>();

  let rustBatch: ReturnType<typeof createRustInteractiveRerouteBatch> = null;
  if (
    movedNodes.length !== model.nodes.length &&
    canRustBatchInteractiveReroutes(movedNodes.length, model.edges.length)
  ) {
    let eligible = 0;
    for (let index = 0; index < 16; index++) {
      const edge = model.edges[Math.floor((index * model.edges.length) / 16)]!;
      const candidate = routeCandidate(
        edge,
        nodesById,
        previousMeta,
        movedNodeIds,
      );
      if (
        candidate &&
        canRustSelectInteractiveRoute(candidate) &&
        !outside(bounds, straightBounds(candidate))
      )
        eligible++;
    }
    if (eligible >= 4)
      rustBatch = createRustInteractiveRerouteBatch(
        movedNodes,
        model.edges.length,
      );
  }

  if (rustBatch) {
    for (let start = 0; start < model.edges.length; start += 64) {
      const entries: {
        id: EdgeId;
        candidate: InteractiveRoutingCandidate | null;
        rustIndex: number;
      }[] = [];
      const candidates: InteractiveRoutingCandidate[] = [];
      for (const edge of model.edges.slice(start, start + 64)) {
        yield;
        const candidate = routeCandidate(
          edge,
          nodesById,
          previousMeta,
          movedNodeIds,
        );
        const rustIndex =
          candidate && canRustSelectInteractiveRoute(candidate)
            ? candidates.push(candidate) - 1
            : -1;
        entries.push({ id: edge.id, candidate, rustIndex });
      }
      const decisions = rustBatch(candidates);
      for (const { id, candidate, rustIndex } of entries) {
        if (!candidate) {
          reroute.add(id);
          continue;
        }
        const decision = rustIndex < 0 ? undefined : decisions?.[rustIndex];
        if (decision === 0) continue;
        if (
          decision === 1 ||
          (yield* routeNeedsObstacleReroute(candidate, movedNodes, bounds))
        )
          reroute.add(id);
      }
      yield;
    }
    return reroute;
  }

  for (const edge of model.edges) {
    yield;
    const candidate = routeCandidate(
      edge,
      nodesById,
      previousMeta,
      movedNodeIds,
    );
    if (
      !candidate ||
      (yield* routeNeedsObstacleReroute(candidate, movedNodes, bounds))
    ) {
      reroute.add(edge.id);
    }
  }

  return reroute;
}

function routeCandidate(
  edge: GraphEdge,
  nodesById: Map<NodeId, GraphNode>,
  previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
  movedNodeIds: ReadonlySet<NodeId>,
): InteractiveRoutingCandidate | null {
  const previous = previousMeta.get(edge.id);
  if (
    movedNodeIds.has(edge.source) ||
    movedNodeIds.has(edge.target) ||
    edge.source === edge.target ||
    previous?.status === "pending" ||
    previous?.status === "unresolved" ||
    (previous?.controlPointWeights.length ?? 0) > 1 ||
    (previous?.bowPx ?? 0) !== 0
  )
    return null;
  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);
  return source && target && previous
    ? { source, target, curve: previous }
    : null;
}

function straightBounds({
  source,
  target,
}: InteractiveRoutingCandidate): Bounds {
  const margin =
    85 +
    Number.EPSILON *
      Math.max(
        1,
        Math.abs(source.x),
        Math.abs(source.y),
        Math.abs(target.x),
        Math.abs(target.y),
      ) *
      8;
  return {
    x1: Math.min(source.x, target.x) - margin,
    x2: Math.max(source.x, target.x) + margin,
    y1: Math.min(source.y, target.y) - margin,
    y2: Math.max(source.y, target.y) + margin,
  };
}

function* routeNeedsObstacleReroute(
  candidate: InteractiveRoutingCandidate,
  movedNodes: ReturnType<typeof movedObstacle>[],
  bounds: Bounds,
): Generator<void, boolean> {
  const { source, target, curve } = candidate;
  const isStraight =
    curve.controlPointDistancesPx.every((distance) => distance === 0) &&
    curve.controlPointWeights.every((weight) => weight >= 0 && weight <= 1);
  const edgeBounds = isStraight ? straightBounds(candidate) : null;
  // A drag far from this straight edge can reject the entire selection.
  if (edgeBounds && outside(bounds, edgeBounds)) return false;
  const distanceToNode = createCurveNodeDistance(source, target, curve);
  for (const [index, node] of movedNodes.entries()) {
    if (index % 64 === 0) yield;
    if (edgeBounds && outside(node, edgeBounds)) continue;
    const clearance = nodeGeometryClearance(node, 84);
    if (distanceToNode(node, clearance) < clearance) {
      return true;
    }
  }
  return false;
}

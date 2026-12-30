import type { EdgeId, GraphEdge, GraphModel, NodeId } from "./model";

export function edgePairKey(source: string, target: string, directed: boolean) {
  return JSON.stringify(
    directed || source <= target ? [source, target] : [target, source],
  );
}

/** Accept each endpoint pair once, without serializing IDs or choosing a separator. */
export function createEdgePairFilter(directed: boolean) {
  const seen = new Map<NodeId, Set<NodeId>>();
  return (source: NodeId, target: NodeId) => {
    if (!directed && source > target) [source, target] = [target, source];
    let targets = seen.get(source);
    if (!targets) {
      targets = new Set();
      seen.set(source, targets);
    }
    if (targets.has(target)) return false;
    targets.add(target);
    return true;
  };
}

export function canUseEdgeEndpoints(
  model: GraphModel,
  source: NodeId,
  target: NodeId,
  ignoreEdgeId?: EdgeId,
) {
  const { allowSelfLoops, allowMultiEdges, directed } = model.settings;
  if (!allowSelfLoops && source === target) return false;
  if (
    !model.nodes.some((node) => node.id === source) ||
    (source !== target && !model.nodes.some((node) => node.id === target))
  )
    return false;

  if (allowMultiEdges) return true;
  return !model.edges.some(
    (edge) =>
      edge.id !== ignoreEdgeId &&
      ((edge.source === source && edge.target === target) ||
        (!directed && edge.source === target && edge.target === source)),
  );
}

/** Check in insertion order. Replacing edges vacate their old pairs together. */
export function createEdgeBatchFilter(
  model: GraphModel,
  replacing?: ReadonlySet<EdgeId>,
) {
  const nodeIds = new Set(model.nodes.map((node) => node.id));
  const { allowMultiEdges, allowSelfLoops, directed } = model.settings;
  const firstPair = allowMultiEdges ? null : createEdgePairFilter(directed);
  if (firstPair) {
    for (const edge of model.edges) {
      if (!replacing?.has(edge.id)) firstPair(edge.source, edge.target);
    }
  }
  return (source: NodeId, target: NodeId) =>
    nodeIds.has(source) &&
    nodeIds.has(target) &&
    (allowSelfLoops || source !== target) &&
    (!firstPair || firstPair(source, target));
}

export function filterAddableEdges(model: GraphModel, edges: GraphEdge[]) {
  if (!edges.length) return [];
  const accept = createEdgeBatchFilter(model);
  return edges.filter(({ source, target }) => accept(source, target));
}

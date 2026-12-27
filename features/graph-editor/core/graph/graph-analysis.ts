import type { GraphModel, NodeId } from "./model";
import { getNodeByOrder } from "./selectors";

export function orderedNodeIds(model: GraphModel) {
  return getNodeByOrder(model).map((node) => node.id);
}

export function prioritizeRoot(nodeIds: NodeId[], rootNodeId?: NodeId) {
  if (!rootNodeId || !nodeIds.includes(rootNodeId)) {
    return nodeIds;
  }

  return [rootNodeId, ...nodeIds.filter((nodeId) => nodeId !== rootNodeId)];
}

export function orderIndex(nodeIds: NodeId[]) {
  return new Map(nodeIds.map((nodeId, index) => [nodeId, index]));
}

export function graphAdjacency(model: GraphModel, directed: boolean) {
  const adjacency = new Map<NodeId, Set<NodeId>>(
    model.nodes.map((node) => [node.id, new Set<NodeId>()]),
  );

  for (const edge of model.edges) {
    if (!adjacency.has(edge.source) || !adjacency.has(edge.target)) continue;

    adjacency.get(edge.source)!.add(edge.target);
    if (!directed) adjacency.get(edge.target)!.add(edge.source);
  }

  return adjacency;
}

// Visit each child once. Node order breaks ties so reordering edges does
// not change the chosen parent or the order of nodes in a component.
export function visitBreadthFirst(
  root: NodeId,
  adjacency: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  order: ReadonlyMap<NodeId, number>,
  visited: Set<NodeId>,
  visit?: (nodeId: NodeId, depth: number, parent: NodeId | null) => void,
) {
  const queue = [root];
  visited.add(root);
  visit?.(root, 0, null);
  let head = 0;
  for (let depth = 1; head < queue.length; depth++) {
    const levelEnd = queue.length;
    while (head < levelEnd) {
      const current = queue[head++]!;
      const neighbors = [...(adjacency.get(current) ?? [])].sort(
        (a, b) => order.get(a)! - order.get(b)!,
      );
      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        visit?.(neighbor, depth, current);
        queue.push(neighbor);
      }
    }
  }
  return queue;
}

export function connectedComponents(
  model: GraphModel,
  adjacency = graphAdjacency(model, false),
) {
  const nodeIds = orderedNodeIds(model);
  const order = orderIndex(nodeIds);
  const visited = new Set<NodeId>();
  const components: NodeId[][] = [];
  for (const start of nodeIds) {
    if (!visited.has(start))
      components.push(visitBreadthFirst(start, adjacency, order, visited));
  }
  return components;
}

export function indexComponents(components: NodeId[][]) {
  const byNode = new Map<NodeId, number>();
  components.forEach((component, index) => {
    for (const node of component) byNode.set(node, index);
  });
  return byNode;
}

export function stronglyConnectedComponents(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  const order = orderIndex(nodeIds);
  const adjacency = graphAdjacency(model, true);
  const indexByNode = new Map<NodeId, number>();
  const lowLink = new Map<NodeId, number>();
  const stack: NodeId[] = [];
  const onStack = new Set<NodeId>();
  const components: NodeId[][] = [];
  const firstOrderByComponent = new Map<NodeId[], number>();
  let index = 0;

  const visit = (nodeId: NodeId) => {
    indexByNode.set(nodeId, index);
    lowLink.set(nodeId, index);
    index += 1;
    stack.push(nodeId);
    onStack.add(nodeId);

    for (const neighbor of adjacency.get(nodeId) ?? []) {
      if (!indexByNode.has(neighbor)) {
        visit(neighbor);
        lowLink.set(
          nodeId,
          Math.min(lowLink.get(nodeId)!, lowLink.get(neighbor)!),
        );
      } else if (onStack.has(neighbor)) {
        lowLink.set(
          nodeId,
          Math.min(lowLink.get(nodeId)!, indexByNode.get(neighbor)!),
        );
      }
    }

    if (lowLink.get(nodeId) !== indexByNode.get(nodeId)) return;

    const component: NodeId[] = [];
    let firstOrder = Infinity;
    let current: NodeId | undefined;

    do {
      current = stack.pop();
      if (!current) break;
      onStack.delete(current);
      component.push(current);
      firstOrder = Math.min(firstOrder, order.get(current)!);
    } while (current !== nodeId);

    components.push(component);
    firstOrderByComponent.set(component, firstOrder);
  };

  for (const nodeId of nodeIds) {
    if (!indexByNode.has(nodeId)) {
      visit(nodeId);
    }
  }

  return components.sort(
    (a, b) => firstOrderByComponent.get(a)! - firstOrderByComponent.get(b)!,
  );
}

export function degreeMap(model: GraphModel) {
  const degrees = new Map<NodeId, number>(
    model.nodes.map((node) => [node.id, 0]),
  );

  for (const edge of model.edges) {
    if (degrees.has(edge.source)) {
      degrees.set(edge.source, degrees.get(edge.source)! + 1);
    }

    if (degrees.has(edge.target)) {
      degrees.set(edge.target, degrees.get(edge.target)! + 1);
    }
  }

  return degrees;
}

export function bipartiteColoring(
  model: GraphModel,
  adjacency = graphAdjacency(model, false),
) {
  const nodeIds = orderedNodeIds(model);
  const color = new Map<NodeId, 0 | 1>();

  for (const nodeId of nodeIds) {
    if (color.has(nodeId)) continue;

    const queue = [nodeId];
    color.set(nodeId, 0);

    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head]!;
      const nextColor = color.get(current) === 0 ? 1 : 0;

      for (const neighbor of adjacency.get(current) ?? []) {
        const seenColor = color.get(neighbor);

        if (seenColor === undefined) {
          color.set(neighbor, nextColor);
          queue.push(neighbor);
        } else if (seenColor !== nextColor) {
          return null;
        }
      }
    }
  }

  return color;
}

export function isBipartite(model: GraphModel) {
  return bipartiteColoring(model) !== null;
}

// Join two valid vertex indices. A failed union closes an undirected cycle.
export function createUnionFind(nodeCount: number) {
  const parents = Array.from({ length: nodeCount }, (_, index) => index);
  function find(node: number) {
    while (parents[node] !== node) {
      parents[node] = parents[parents[node]!]!;
      node = parents[node]!;
    }
    return node;
  }
  return function union(left: number, right: number) {
    const a = find(left);
    const b = find(right);
    if (a === b) return false;
    parents[a] = b;
    return true;
  };
}

export function isForest(model: GraphModel) {
  const indices = orderIndex(model.nodes.map((node) => node.id));
  const union = createUnionFind(model.nodes.length);
  for (const edge of model.edges) {
    const source = indices.get(edge.source);
    const target = indices.get(edge.target);
    if (source === undefined || target === undefined) continue;
    if (!union(source, target)) return false;
  }
  return true;
}

// Kahn's algorithm leaves only vertices on or downstream of a cycle in pending.
export function visitTopologicalEdges<T>(
  outgoing: ReadonlyMap<T, ReadonlySet<T>>,
  visit?: (from: T, to: T) => void,
) {
  const pending = new Map<T, number>();
  for (const targets of outgoing.values()) {
    for (const target of targets) {
      pending.set(target, (pending.get(target) ?? 0) + 1);
    }
  }
  const queue: T[] = [];
  for (const id of outgoing.keys()) if (!pending.has(id)) queue.push(id);

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    for (const next of outgoing.get(current)!) {
      visit?.(current, next);
      const remaining = pending.get(next)! - 1;
      if (remaining === 0) {
        pending.delete(next);
        queue.push(next);
      } else {
        pending.set(next, remaining);
      }
    }
  }
  return pending;
}

export function isDirectedAcyclic(model: GraphModel) {
  return (
    model.settings.directed &&
    visitTopologicalEdges(graphAdjacency(model, true)).size === 0
  );
}

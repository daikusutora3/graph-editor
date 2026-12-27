import type {
  GraphModel,
  NodeId,
} from "@/features/graph-editor/core/graph/model";

type IndexedGraph = {
  nodeCount: number;
  edgeCount: number;
  adjacency: boolean[][];
};

export function verifyModelIntegrity(
  kind: string,
  model: GraphModel,
  fail: (message: string) => void,
): void {
  const nodeIds = new Set<NodeId>();
  const edgeIds = new Set<string>();
  const nodeOrders = new Set<number>();
  const seenEdges = new Set<string>();

  for (const node of model.nodes) {
    if (nodeIds.has(node.id)) {
      fail(`${kind}: duplicate node id ${node.id}`);
    }
    nodeIds.add(node.id);

    if (nodeOrders.has(node.order)) {
      fail(`${kind}: duplicate node order ${node.order}`);
    }
    nodeOrders.add(node.order);
  }

  for (const edge of model.edges) {
    if (edgeIds.has(edge.id)) {
      fail(`${kind}: duplicate edge id ${edge.id}`);
    }
    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      fail(`${kind}: edge ${edge.id} references a missing endpoint`);
      continue;
    }

    if (edge.source === edge.target) {
      if (!model.settings.allowSelfLoops) {
        fail(`${kind}: self loop is present while self loops are disabled`);
      }
      continue;
    }

    const edgeKey = model.settings.directed
      ? `${edge.source}\u0000${edge.target}`
      : [edge.source, edge.target].sort().join("\u0000");
    if (seenEdges.has(edgeKey) && !model.settings.allowMultiEdges) {
      fail(`${kind}: duplicate edge ${edge.source}-${edge.target}`);
    }
    seenEdges.add(edgeKey);
  }
}

function toIndexedGraph(model: GraphModel): IndexedGraph {
  const nodeIndexById = new Map<NodeId, number>(
    model.nodes.map((node, index) => [node.id, index]),
  );
  const nodeCount = model.nodes.length;
  const adjacency = Array.from({ length: nodeCount }, () =>
    Array<boolean>(nodeCount).fill(false),
  );

  for (const edge of model.edges) {
    const source = nodeIndexById.get(edge.source);
    const target = nodeIndexById.get(edge.target);
    if (source == null || target == null || source === target) continue;
    adjacency[source][target] = true;
    adjacency[target][source] = true;
  }

  return {
    nodeCount,
    edgeCount: model.edges.length,
    adjacency,
  };
}

function neighborMap(model: GraphModel): Map<NodeId, Set<NodeId>> {
  const neighbors = new Map<NodeId, Set<NodeId>>(
    model.nodes.map((node) => [node.id, new Set<NodeId>()]),
  );
  for (const edge of model.edges) {
    neighbors.get(edge.source)?.add(edge.target);
    neighbors.get(edge.target)?.add(edge.source);
  }
  return neighbors;
}

export function countBridges(model: GraphModel): number {
  const neighbors = neighborMap(model);
  const discovery = new Map<NodeId, number>();
  const low = new Map<NodeId, number>();
  let time = 0;
  let bridges = 0;

  function visit(nodeId: NodeId, parentId: NodeId | null): void {
    time += 1;
    discovery.set(nodeId, time);
    low.set(nodeId, time);

    for (const next of neighbors.get(nodeId) ?? []) {
      if (next === parentId) continue;

      if (!discovery.has(next)) {
        visit(next, nodeId);
        low.set(
          nodeId,
          Math.min(low.get(nodeId) ?? time, low.get(next) ?? time),
        );
        if ((low.get(next) ?? 0) > (discovery.get(nodeId) ?? 0)) {
          bridges += 1;
        }
      } else {
        low.set(
          nodeId,
          Math.min(low.get(nodeId) ?? time, discovery.get(next) ?? time),
        );
      }
    }
  }

  for (const node of model.nodes) {
    if (!discovery.has(node.id)) {
      visit(node.id, null);
    }
  }

  return bridges;
}

export function hasNumericWeights(model: GraphModel): boolean {
  return model.edges.every(
    ({ weight }) =>
      weight != null && weight.trim() !== "" && Number.isFinite(Number(weight)),
  );
}

export function isRegular(model: GraphModel, degree: number): boolean {
  const neighbors = neighborMap(model);
  return model.nodes.every((node) => neighbors.get(node.id)?.size === degree);
}

export function isTriangleFree(model: GraphModel): boolean {
  const graph = toIndexedGraph(model);

  for (let a = 0; a < graph.nodeCount; a += 1) {
    for (let b = a + 1; b < graph.nodeCount; b += 1) {
      if (!graph.adjacency[a][b]) continue;
      for (let c = b + 1; c < graph.nodeCount; c += 1) {
        if (graph.adjacency[a][c] && graph.adjacency[b][c]) {
          return false;
        }
      }
    }
  }

  return true;
}

export function chromaticNumber(model: GraphModel): number {
  const graph = toIndexedGraph(model);
  if (graph.nodeCount === 0) return 0;

  for (let colorCount = 1; colorCount <= graph.nodeCount; colorCount += 1) {
    if (canColorWith(graph, colorCount)) {
      return colorCount;
    }
  }

  return graph.nodeCount;
}

function canColorWith(graph: IndexedGraph, colorCount: number): boolean {
  const degrees = graph.adjacency.map((row) => row.filter(Boolean).length);
  const order = Array.from(
    { length: graph.nodeCount },
    (_, index) => index,
  ).sort((a, b) => degrees[b] - degrees[a]);
  const colors = Array<number>(graph.nodeCount).fill(-1);

  function visit(depth: number): boolean {
    if (depth === order.length) return true;

    const node = order[depth];
    for (let color = 0; color < colorCount; color += 1) {
      let valid = true;
      for (let other = 0; other < graph.nodeCount; other += 1) {
        if (graph.adjacency[node][other] && colors[other] === color) {
          valid = false;
          break;
        }
      }

      if (!valid) continue;
      colors[node] = color;
      if (visit(depth + 1)) return true;
      colors[node] = -1;
    }

    return false;
  }

  return visit(0);
}

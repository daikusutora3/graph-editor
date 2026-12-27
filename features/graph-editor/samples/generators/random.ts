import { withNodePositions, gridPositions } from "../basic-samples";
import { orderedNodeIds } from "../../core/graph/graph-analysis";
import type {
  GraphModel,
  GraphSettings,
  NodeId,
  NodePositionMap,
} from "../../core/graph/model";
import type { GraphPosition } from "../../core/graph/graph-coordinates";
import { columnPositions } from "../../layouts/node-positions";
import { createGraphFromEdges } from "./construction";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSpanningTree(
  nodeCount: number,
  random: () => number,
): Array<readonly [number, number]> {
  const order = Array.from({ length: nodeCount }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order.slice(1).map((target, index) => {
    const source = order[Math.floor(random() * (index + 1))];
    return source < target ? [source, target] : [target, source];
  });
}

function pairRank(nodeCount: number, source: number, target: number): number {
  return (source * (2 * nodeCount - source - 1)) / 2 + target - source - 1;
}

function pairAtRank(
  nodeCount: number,
  rank: number,
): readonly [number, number] {
  const width = 2 * nodeCount - 1;
  let source = Math.floor((width - Math.sqrt(width * width - 8 * rank)) / 2);
  const prefix = (index: number) => (index * (2 * nodeCount - index - 1)) / 2;

  while (prefix(source) > rank) source -= 1;
  while (prefix(source + 1) <= rank) source += 1;
  return [source, source + 1 + rank - prefix(source)];
}

function randomSimpleEdges(
  nodeCount: number,
  edgeCount: number,
  random: () => number,
  initial: Array<readonly [number, number]> = [],
): Array<readonly [number, number]> {
  const edges = [...initial];
  const existing = new Set(
    initial.map(([source, target]) => pairRank(nodeCount, source, target)),
  );
  const total = (nodeCount * (nodeCount - 1)) / 2;
  const swaps = new Map<number, number>();
  let remaining = total;
  while (edges.length < edgeCount && remaining > 0) {
    const index = Math.floor(random() * remaining);
    const rank = swaps.get(index) ?? index;
    remaining -= 1;
    swaps.set(index, swaps.get(remaining) ?? remaining);
    swaps.delete(remaining);
    if (!existing.has(rank)) edges.push(pairAtRank(nodeCount, rank));
  }
  return edges;
}

function treeLayerPositions(model: GraphModel): NodePositionMap {
  const ids = orderedNodeIds(model);
  const neighbors = new Map(ids.map((id) => [id, [] as NodeId[]]));
  for (const edge of model.edges) {
    neighbors.get(edge.source)?.push(edge.target);
    neighbors.get(edge.target)?.push(edge.source);
  }
  const layers: NodeId[][] = [];
  const seen = new Set<NodeId>();
  let frontier = ids.slice(0, 1);
  while (frontier.length > 0) {
    layers.push(frontier);
    frontier.forEach((id) => seen.add(id));
    frontier = frontier.flatMap((id) =>
      (neighbors.get(id) ?? []).filter((neighbor) => !seen.has(neighbor)),
    );
  }
  const positions = new Map<NodeId, GraphPosition>();
  layers.forEach((layer, depth) => {
    layer.forEach((id, index) => {
      positions.set(id, {
        x: (index - (layer.length - 1) / 2) * 100,
        y: (depth - (layers.length - 1) / 2) * 112,
      });
    });
  });
  return Object.fromEntries(positions);
}

export function createRandomTreeGraph(
  nodeCount: number,
  seed: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const edges = randomSpanningTree(nodeCount, seededRandom(seed));
  const model = createGraphFromEdges(nodeCount, edges, {
    ...settings,
    directed: false,
  });
  return withNodePositions(model, treeLayerPositions(model));
}

export function createRandomDagGraph(
  nodeCount: number,
  edgeCount: number,
  seed: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const edges = randomSimpleEdges(nodeCount, edgeCount, seededRandom(seed));
  const model = createGraphFromEdges(nodeCount, edges, {
    ...settings,
    directed: true,
  });
  const levels = Array<number>(nodeCount).fill(0);
  const successors = Array.from({ length: nodeCount }, () => [] as number[]);
  edges.forEach(([source, target]) => successors[source].push(target));
  for (let source = 0; source < nodeCount; source += 1) {
    for (const target of successors[source]) {
      levels[target] = Math.max(levels[target], levels[source] + 1);
    }
  }
  const layers: NodeId[][] = Array.from(
    { length: Math.max(...levels, 0) + 1 },
    () => [],
  );
  model.nodes.forEach((node, index) => layers[levels[index]].push(node.id));
  return withNodePositions(model, columnPositions(layers));
}

export function createRandomConnectedGraph(
  nodeCount: number,
  edgeCount: number,
  seed: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const random = seededRandom(seed);
  const tree = randomSpanningTree(nodeCount, random);
  const edges = randomSimpleEdges(nodeCount, edgeCount, random, tree);
  const model = createGraphFromEdges(nodeCount, edges, {
    ...settings,
    directed: false,
  });
  return withNodePositions(model, gridPositions(orderedNodeIds(model)));
}

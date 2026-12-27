import { addNodes, addSampleNode, addSampleEdge } from "../basic-samples";
import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings } from "../../core/graph/model";

export function cycleEdges(...vertices: [number, number, ...number[]]) {
  return vertices.map(
    (from, i) => [from, vertices[(i + 1) % vertices.length]!] as const,
  );
}

export function indexPairs(nodeCount: number, offset = 0) {
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < nodeCount; source += 1) {
    for (let target = source + 1; target < nodeCount; target += 1) {
      edges.push([source + offset, target + offset]);
    }
  }

  return edges;
}

export function withNodeLabels(
  model: GraphModel,
  labels: string[],
): GraphModel {
  return {
    ...model,
    nodes: model.nodes.map((node) => {
      const label = labels[node.order];

      return label ? { ...node, label } : node;
    }),
  };
}

type SampleEdge = readonly [source: number, target: number, weight?: number];

export function createGraphFromEdges(
  nodes: number | readonly (readonly [x: number, y: number])[],
  edges: readonly SampleEdge[],
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids =
    typeof nodes === "number"
      ? addNodes(model, nodes)
      : nodes.map(([x, y], index) =>
          addSampleNode(model, `n${index}`, { x, y }),
        );

  for (const [source, target, weight] of edges) {
    if (!ids[source] || !ids[target]) continue;
    addSampleEdge(model, ids[source], ids[target], weight);
  }
  return model;
}

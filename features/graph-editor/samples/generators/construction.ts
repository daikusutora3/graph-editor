import { addNodes, addUnitEdge } from "../basic-samples";
import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings } from "../../core/graph/model";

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

export function createGraphFromEdges(
  nodeCount: number,
  edges: Array<readonly [number, number]>,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, Math.max(0, nodeCount));

  edges.forEach(([source, target], index) => {
    if (!ids[source] || !ids[target]) return;
    addUnitEdge(model, index, ids[source], ids[target]);
  });

  return model;
}

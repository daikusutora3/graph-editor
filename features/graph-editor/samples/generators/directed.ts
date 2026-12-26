import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { withNodeLabels, createGraphFromEdges } from "./construction";

export function createDagGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 4],
      [3, 5],
      [4, 5],
    ],
    { ...settings, directed: true },
  );
}

export function createSccDemoGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 3],
      [4, 5],
      [5, 6],
      [6, 5],
    ],
    { ...settings, directed: true },
  );
}

export function createFlowNetworkGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 4],
    [3, 5],
    [4, 5],
    [1, 5],
  ];
  const weights = ["10", "8", "5", "4", "7", "7", "10", "6"];
  const model = createGraphFromEdges(6, edges, {
    ...settings,
    directed: true,
    weighted: true,
    weightKind: "number",
  });

  model.edges = model.edges.map((edge, index) => ({
    ...edge,
    weight: weights[index],
  }));

  return withNodeLabels(model, ["s", "a", "b", "c", "d", "t"]);
}

export function createWeightedGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
    [1, 3],
    [2, 3],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 5],
  ];
  const weights = ["4", "2", "1", "5", "8", "10", "2", "6", "3"];
  const model = createGraphFromEdges(6, edges, {
    ...settings,
    weighted: true,
    weightKind: "number",
  });

  model.edges = model.edges.map((edge, index) => ({
    ...edge,
    weight: weights[index],
  }));

  return model;
}

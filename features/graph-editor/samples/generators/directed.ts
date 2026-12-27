import type { GraphModel, GraphSettings } from "../../core/graph/model";
import {
  withNodeLabels,
  createGraphFromEdges,
  cycleEdges,
} from "./construction";

export function createDagGraph(settings: Partial<GraphSettings>): GraphModel {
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
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      ...cycleEdges(0, 1, 2),
      [2, 3],
      ...cycleEdges(3, 4),
      [4, 5],
      ...cycleEdges(5, 6),
    ],
    { ...settings, directed: true },
  );
}

export function createFlowNetworkGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createGraphFromEdges(
    6,
    [
      [0, 1, 10],
      [0, 2, 8],
      [1, 3, 5],
      [1, 4, 4],
      [2, 4, 7],
      [3, 5, 7],
      [4, 5, 10],
      [1, 5, 6],
    ],
    {
      ...settings,
      directed: true,
      weighted: true,
      weightKind: "number",
    },
  );

  return withNodeLabels(model, ["s", "a", "b", "c", "d", "t"]);
}

export function createWeightedGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1, 4],
      [0, 2, 2],
      [1, 2, 1],
      [1, 3, 5],
      [2, 3, 8],
      [2, 4, 10],
      [3, 4, 2],
      [3, 5, 6],
      [4, 5, 3],
    ],
    {
      ...settings,
      weighted: true,
      weightKind: "number",
    },
  );
}

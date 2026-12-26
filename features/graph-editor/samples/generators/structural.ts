import { addUnitEdge } from "../basic-samples";
import {
  createEmptyGraphModel,
  createNode,
} from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings, NodeId } from "../../core/graph/model";
import { createGraphFromEdges } from "./construction";

export const PERMUTATION_ORDER = [2, 5, 6, 1, 3, 4] as const;

function completeEdges(nodeCount: number, offset = 0) {
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < nodeCount; source += 1) {
    for (let target = source + 1; target < nodeCount; target += 1) {
      edges.push([source + offset, target + offset]);
    }
  }

  return edges;
}

export function createChordalGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
      [1, 4],
      [2, 4],
      [2, 5],
      [3, 5],
    ],
    settings,
  );
}

export function createIntervalGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const intervals = [
    [0, 3],
    [1, 4],
    [2, 5],
    [5, 7],
    [6, 9],
    [8, 10],
  ] as const;
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < intervals.length; source += 1) {
    for (let target = source + 1; target < intervals.length; target += 1) {
      if (
        intervals[source][0] <= intervals[target][1] &&
        intervals[target][0] <= intervals[source][1]
      ) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(intervals.length, edges, settings);
}

export function createSplitGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      ...completeEdges(3),
      [3, 0],
      [4, 0],
      [4, 1],
      [5, 1],
      [5, 2],
      [6, 0],
      [6, 1],
      [6, 2],
    ],
    settings,
  );
}

export function createCographGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1],
      [0, 2],
      [1, 2],
      [3, 4],
      [5, 0],
      [5, 1],
      [5, 2],
      [5, 3],
      [5, 4],
    ],
    settings,
  );
}

export function createThresholdGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1],
      [0, 3],
      [1, 3],
      [2, 3],
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
    ],
    settings,
  );
}

export function createLineGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < 8; source += 1) {
    for (let target = source + 1; target < 8; target += 1) {
      const sameSide = Math.floor(source / 4) === Math.floor(target / 4);
      const sameColumn = source % 4 === target % 4;

      if (sameSide || sameColumn) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(8, edges, settings);
}

export function createPermutationGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < PERMUTATION_ORDER.length; source += 1) {
    for (
      let target = source + 1;
      target < PERMUTATION_ORDER.length;
      target += 1
    ) {
      if (PERMUTATION_ORDER[source] > PERMUTATION_ORDER[target]) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(PERMUTATION_ORDER.length, edges, settings);
}

export function createComparabilityGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      [0, 2],
      [0, 3],
      [1, 3],
      [1, 4],
      [2, 5],
      [3, 5],
      [3, 6],
      [4, 6],
      [0, 5],
      [0, 6],
      [1, 5],
      [1, 6],
    ],
    settings,
  );
}

export function createChainGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const leftIds: NodeId[] = [];
  const rightIds: NodeId[] = [];

  for (let index = 0; index < 3; index += 1) {
    const leftId = `l${index}`;
    const rightId = `r${index}`;
    leftIds.push(leftId);
    rightIds.push(rightId);
    model.nodes.push(
      createNode({
        id: leftId,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        x: -150,
        y: (index - 1) * 96,
      }),
      createNode({
        id: rightId,
        label: String(model.nodes.length + 1 + model.settings.indexBase),
        order: model.nodes.length + 1,
        x: 150,
        y: (index - 1) * 96,
      }),
    );
  }

  let edgeIndex = 0;
  leftIds.forEach((source, sourceIndex) => {
    rightIds.slice(0, 3 - sourceIndex).forEach((target) => {
      addUnitEdge(model, edgeIndex, source, target);
      edgeIndex += 1;
    });
  });

  return model;
}

export function createDistanceHereditaryGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    8,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [2, 5],
      [0, 6],
      [2, 6],
      [1, 7],
      [3, 7],
    ],
    settings,
  );
}

export function createPlanarGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [1, 5],
      [2, 5],
      [2, 6],
      [3, 6],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 4],
    ],
    settings,
  );
}

export function createOuterplanarGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const nodeCount = 7;
  const edges: Array<readonly [number, number]> = [];

  for (let index = 0; index < nodeCount; index += 1) {
    edges.push([index, (index + 1) % nodeCount]);
  }

  for (let index = 2; index < nodeCount - 1; index += 1) {
    edges.push([0, index]);
  }

  return createGraphFromEdges(nodeCount, edges, settings);
}

export function createBlockGraph(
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
      [4, 2],
      [4, 5],
      [5, 6],
      [6, 4],
    ],
    settings,
  );
}

export function createCactusGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    9,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 2],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 6],
    ],
    settings,
  );
}

export function createSeriesParallelGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    8,
    [
      [0, 1],
      [1, 2],
      [2, 7],
      [0, 3],
      [3, 7],
      [0, 4],
      [4, 5],
      [5, 6],
      [6, 7],
    ],
    settings,
  );
}

export function createPartialKTreeGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [0, 3],
      [1, 3],
      [1, 4],
      [2, 4],
      [2, 5],
      [3, 5],
      [3, 6],
      [4, 6],
    ],
    settings,
  );
}

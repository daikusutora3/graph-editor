import { addUnitEdge } from "../basic-samples";
import {
  createEmptyGraphModel,
  createNode,
} from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { createGraphFromEdges } from "./construction";
import { createStarGraph } from "./standard";

export function createDisconnectedGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const points = [
    { x: -230, y: 0 },
    { x: -120, y: 0 },
    { x: -10, y: 0 },
    { x: 145, y: -95 },
    { x: 255, y: 35 },
    { x: 85, y: 65 },
  ];
  const ids = points.map((point, index) => {
    const id = `n${index}`;
    model.nodes.push(
      createNode({
        id,
        label: String(index + model.settings.indexBase),
        order: index,
        ...point,
      }),
    );
    return id;
  });
  const edges = [
    [0, 1],
    [1, 2],
    [3, 4],
    [4, 5],
    [5, 3],
  ] as const;

  edges.forEach(([source, target], index) => {
    addUnitEdge(model, index, ids[source], ids[target]);
  });

  return model;
}

export function createHouseGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const points = [
    { x: -120, y: 80 },
    { x: 120, y: 80 },
    { x: 120, y: -70 },
    { x: -120, y: -70 },
    { x: 0, y: -175 },
  ];
  const ids = points.map((point, index) => {
    const id = `n${index}`;
    model.nodes.push(
      createNode({
        id,
        label: String(index + model.settings.indexBase),
        order: index,
        ...point,
      }),
    );
    return id;
  });
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [3, 4],
    [4, 2],
  ] as const;

  edges.forEach(([source, target], index) => {
    addUnitEdge(model, index, ids[source], ids[target]);
  });

  return model;
}

export function createButterflyGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const points = [
    { x: 0, y: 0 },
    { x: -145, y: -95 },
    { x: -145, y: 95 },
    { x: 145, y: -95 },
    { x: 145, y: 95 },
  ];
  const ids = points.map((point, index) => {
    const id = `n${index}`;
    model.nodes.push(
      createNode({
        id,
        label: String(index + model.settings.indexBase),
        order: index,
        ...point,
      }),
    );
    return id;
  });
  const edges = [
    [0, 1],
    [1, 2],
    [2, 0],
    [0, 3],
    [3, 4],
    [4, 0],
  ] as const;

  edges.forEach(([source, target], index) => {
    addUnitEdge(model, index, ids[source], ids[target]);
  });

  return model;
}

export function createClawGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createStarGraph(3, settings);
}

export function createDiamondGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    4,
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
    ],
    settings,
  );
}

export function createPawGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    4,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
    ],
    settings,
  );
}

export function createBullGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    5,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [0, 3],
      [1, 4],
    ],
    settings,
  );
}

export function createGemGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    5,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [4, 0],
      [4, 1],
      [4, 2],
      [4, 3],
    ],
    settings,
  );
}

export function createHouseXGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    5,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 2],
      [0, 2],
      [1, 3],
    ],
    settings,
  );
}

export function createCaterpillarGraph(
  spineCount = 5,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let index = 0; index < spineCount - 1; index += 1) {
    edges.push([index, index + 1]);
  }

  for (let index = 0; index < spineCount; index += 1) {
    edges.push([index, spineCount + index * 2]);
    edges.push([index, spineCount + index * 2 + 1]);
  }

  return createGraphFromEdges(spineCount * 3, edges, settings);
}

export function createBarbellGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    8,
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
      [4, 5],
      [4, 6],
      [4, 7],
      [5, 6],
      [5, 7],
      [6, 7],
      [2, 4],
    ],
    settings,
  );
}

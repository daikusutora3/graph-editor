import { layoutPoint, withNodePositions, addUnitEdge } from "../basic-samples";
import {
  createEmptyGraphModel,
  createNode,
} from "../../core/graph/graph-factory";
import { orderedNodeIds } from "../../core/graph/graph-analysis";
import type { GraphModel, GraphSettings, NodeId } from "../../core/graph/model";
import { octahedralPositions } from "../positions/fixed";
import { createGraphFromEdges } from "./construction";
import { createCompleteGraph } from "./standard";

export function createCubeGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids: NodeId[] = [];
  const points = [
    { x: -190, y: -190 },
    { x: 190, y: -190 },
    { x: -190, y: 190 },
    { x: 190, y: 190 },
    { x: -70, y: -70 },
    { x: 70, y: -70 },
    { x: -70, y: 70 },
    { x: 70, y: 70 },
  ];

  points.forEach((point, index) => {
    const id = `n${index}`;
    ids.push(id);
    model.nodes.push(
      createNode({
        id,
        label: String(index + model.settings.indexBase),
        order: index,
        ...point,
      }),
    );
  });

  let edgeIndex = 0;
  for (let source = 0; source < ids.length; source += 1) {
    for (let bit = 0; bit < 3; bit += 1) {
      const target = source ^ (1 << bit);
      if (source < target) {
        addUnitEdge(model, edgeIndex, ids[source], ids[target]);
        edgeIndex += 1;
      }
    }
  }

  return model;
}

export function createPrismGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    6,
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [3, 4],
      [4, 5],
      [5, 3],
      [0, 3],
      [1, 4],
      [2, 5],
    ],
    settings,
  );
}

export function createPetersenGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const outerIds: NodeId[] = [];
  const innerIds: NodeId[] = [];

  for (let index = 0; index < 5; index += 1) {
    const outerPoint = layoutPoint(index, 5);
    const innerPoint = {
      x: Math.round(outerPoint.x * 0.46),
      y: Math.round(outerPoint.y * 0.46),
    };
    const outerId = `o${index}`;
    const innerId = `i${index}`;
    outerIds.push(outerId);
    innerIds.push(innerId);
    model.nodes.push(
      createNode({
        id: outerId,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        ...outerPoint,
      }),
      createNode({
        id: innerId,
        label: String(model.nodes.length + 1 + model.settings.indexBase),
        order: model.nodes.length + 1,
        ...innerPoint,
      }),
    );
  }

  let edgeIndex = 0;
  for (let index = 0; index < 5; index += 1) {
    addUnitEdge(model, edgeIndex, outerIds[index], outerIds[(index + 1) % 5]);
    edgeIndex += 1;
    addUnitEdge(model, edgeIndex, outerIds[index], innerIds[index]);
    edgeIndex += 1;
    addUnitEdge(model, edgeIndex, innerIds[index], innerIds[(index + 2) % 5]);
    edgeIndex += 1;
  }

  return model;
}

export function createTetrahedralGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createCompleteGraph(4, settings);
}

export function createOctahedralGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createGraphFromEdges(
    6,
    [
      [0, 1],
      [0, 2],
      [0, 4],
      [0, 5],
      [1, 2],
      [1, 3],
      [1, 5],
      [2, 3],
      [2, 4],
      [3, 4],
      [3, 5],
      [4, 5],
    ],
    settings,
  );
  const ids = orderedNodeIds(model);
  const positions = octahedralPositions(ids);

  return withNodePositions(model, positions);
}

export function createIcosahedralGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let index = 0; index < 5; index += 1) {
    const upper = index + 1;
    const nextUpper = ((index + 1) % 5) + 1;
    const lower = index + 6;
    const previousLower = ((index + 4) % 5) + 6;
    const nextLower = ((index + 1) % 5) + 6;

    edges.push(
      [0, upper],
      [upper, nextUpper],
      [upper, lower],
      [upper, previousLower],
      [11, lower],
      [lower, nextLower],
    );
  }

  return createGraphFromEdges(12, edges, settings);
}

export function createHeawoodGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const pointIds: NodeId[] = [];
  const lineIds: NodeId[] = [];

  for (let index = 0; index < 7; index += 1) {
    const pointId = `p${index}`;
    const lineId = `l${index}`;
    pointIds.push(pointId);
    lineIds.push(lineId);
    model.nodes.push(
      createNode({
        id: pointId,
        label: `P${index + 1}`,
        order: model.nodes.length,
        x: -150,
        y: (index - 3) * 74,
      }),
      createNode({
        id: lineId,
        label: `L${index + 1}`,
        order: model.nodes.length + 1,
        x: 150,
        y: (index - 3) * 74,
      }),
    );
  }

  const fanoLines = [
    [0, 1, 3],
    [1, 2, 4],
    [2, 3, 5],
    [3, 4, 6],
    [4, 5, 0],
    [5, 6, 1],
    [6, 0, 2],
  ] as const;

  let edgeIndex = 0;
  fanoLines.forEach((points, lineIndex) => {
    points.forEach((pointIndex) => {
      addUnitEdge(model, edgeIndex, pointIds[pointIndex], lineIds[lineIndex]);
      edgeIndex += 1;
    });
  });

  return model;
}

export function createGeneralizedPetersenGraph(
  vertexCount = 7,
  skip = 2,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const outerIds: NodeId[] = [];
  const innerIds: NodeId[] = [];

  for (let index = 0; index < vertexCount; index += 1) {
    const outerId = `o${index}`;
    const innerId = `i${index}`;
    const outerPoint = layoutPoint(index, vertexCount);
    outerIds.push(outerId);
    innerIds.push(innerId);
    model.nodes.push(
      createNode({
        id: outerId,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        ...outerPoint,
      }),
      createNode({
        id: innerId,
        label: String(model.nodes.length + 1 + model.settings.indexBase),
        order: model.nodes.length + 1,
        x: Math.round(outerPoint.x * 0.5),
        y: Math.round(outerPoint.y * 0.5),
      }),
    );
  }

  let edgeIndex = 0;
  for (let index = 0; index < vertexCount; index += 1) {
    addUnitEdge(
      model,
      edgeIndex,
      outerIds[index],
      outerIds[(index + 1) % vertexCount],
    );
    edgeIndex += 1;
    addUnitEdge(model, edgeIndex, outerIds[index], innerIds[index]);
    edgeIndex += 1;
    addUnitEdge(
      model,
      edgeIndex,
      innerIds[index],
      innerIds[(index + skip) % vertexCount],
    );
    edgeIndex += 1;
  }

  return model;
}

export function createMobiusLadderGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    8,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 0],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
    settings,
  );
}

export function createMoserSpindleGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    7,
    [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 3],
      [3, 4],
      [3, 5],
      [4, 5],
      [4, 6],
      [5, 6],
      [0, 6],
    ],
    settings,
  );
}

export function createDodecahedralGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createGraphFromEdges(
    20,
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
      [10, 11],
      [11, 12],
      [12, 13],
      [13, 14],
      [14, 5],
      [15, 16],
      [16, 17],
      [17, 18],
      [18, 19],
      [19, 15],
      [0, 5],
      [1, 7],
      [2, 9],
      [3, 11],
      [4, 13],
      [15, 6],
      [16, 8],
      [17, 10],
      [18, 12],
      [19, 14],
    ],
    settings,
  );
}

import { doubleCirclePositions } from "../positions/standard";
import {
  addSampleNode,
  addSampleEdge,
  withNodePositions,
} from "../basic-samples";
import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings, NodeId } from "../../core/graph/model";
import { createGraphFromEdges } from "./construction";

export function createPrismGraph(settings: Partial<GraphSettings>): GraphModel {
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

export function createOctahedralGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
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
}

export function createIcosahedralGraph(
  settings: Partial<GraphSettings>,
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
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const pointIds: NodeId[] = [];
  const lineIds: NodeId[] = [];

  for (let index = 0; index < 7; index += 1) {
    pointIds.push(
      addSampleNode(model, `p${index}`, { label: `P${index + 1}` }),
    );
    lineIds.push(addSampleNode(model, `l${index}`, { label: `L${index + 1}` }));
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

  fanoLines.forEach((points, lineIndex) => {
    points.forEach((pointIndex) => {
      addSampleEdge(model, pointIds[pointIndex], lineIds[lineIndex]);
    });
  });

  return withNodePositions(
    model,
    doubleCirclePositions(pointIds, lineIds, 225, 112),
  );
}

export function createGeneralizedPetersenGraph(
  vertexCount: number,
  skip: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const outer = (i: number) => `o${i % vertexCount}`;
  const inner = (i: number) => `i${i % vertexCount}`;
  for (let i = 0; i < vertexCount; i += 1) {
    const a = addSampleNode(model, outer(i));
    const b = addSampleNode(model, inner(i));
    addSampleEdge(model, a, outer(i + 1));
    addSampleEdge(model, a, b);
    addSampleEdge(model, b, inner(i + skip));
  }
  return model;
}

export function createMobiusLadderGraph(
  settings: Partial<GraphSettings>,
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
  settings: Partial<GraphSettings>,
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
  settings: Partial<GraphSettings>,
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

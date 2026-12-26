import {
  layoutPoint,
  addNodes,
  addUnitEdge,
  createPathGraph,
  createCycleGraph,
  createTreeGraph,
} from "../basic-samples";
import {
  createEmptyGraphModel,
  createNode,
} from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings, NodeId } from "../../core/graph/model";
import { createGraphFromEdges } from "./construction";

export function createEdgelessGraph(
  nodeCount = 6,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  addNodes(model, Math.max(0, nodeCount));
  return model;
}

export function createStarGraph(
  leafCount = 5,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, Math.max(0, leafCount) + 1);
  for (let index = 1; index < ids.length; index += 1) {
    addUnitEdge(model, index - 1, ids[0], ids[index]);
  }
  return model;
}

export function createCompleteGraph(
  nodeCount = 5,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, Math.max(0, nodeCount));
  let edgeIndex = 0;

  for (let source = 0; source < ids.length; source += 1) {
    for (let target = source + 1; target < ids.length; target += 1) {
      addUnitEdge(model, edgeIndex, ids[source], ids[target]);
      edgeIndex += 1;
    }
  }

  return model;
}

export function createBipartiteGraph(
  leftCount = 3,
  rightCount = 3,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const leftIds: NodeId[] = [];
  const rightIds: NodeId[] = [];
  const maxRows = Math.max(leftCount, rightCount, 1);

  for (let index = 0; index < leftCount; index += 1) {
    const id = `l${index}`;
    leftIds.push(id);
    model.nodes.push(
      createNode({
        id,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        x: -150,
        y: (index - (maxRows - 1) / 2) * 96,
      }),
    );
  }

  for (let index = 0; index < rightCount; index += 1) {
    const id = `r${index}`;
    rightIds.push(id);
    model.nodes.push(
      createNode({
        id,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        x: 150,
        y: (index - (maxRows - 1) / 2) * 96,
      }),
    );
  }

  let edgeIndex = 0;
  leftIds.forEach((source) => {
    rightIds.forEach((target) => {
      addUnitEdge(model, edgeIndex, source, target);
      edgeIndex += 1;
    });
  });

  return model;
}

export function createCompleteMultipartiteGraph(
  partSizes = [2, 2, 2],
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(
    model,
    partSizes.reduce((sum, size) => sum + size, 0),
  );
  const parts: number[][] = [];
  let cursor = 0;

  partSizes.forEach((size) => {
    parts.push(Array.from({ length: size }, (_, index) => cursor + index));
    cursor += size;
  });

  let edgeIndex = 0;
  for (let sourcePart = 0; sourcePart < parts.length; sourcePart += 1) {
    for (
      let targetPart = sourcePart + 1;
      targetPart < parts.length;
      targetPart += 1
    ) {
      for (const source of parts[sourcePart]) {
        for (const target of parts[targetPart]) {
          addUnitEdge(model, edgeIndex, ids[source], ids[target]);
          edgeIndex += 1;
        }
      }
    }
  }

  return model;
}

export function createKnightGraph(
  rows: number,
  columns: number,
  settings: Partial<GraphSettings>,
  moves: readonly (readonly [number, number])[],
): GraphModel {
  const edges: Array<readonly [number, number]> = [];
  const seenEdges = new Set<string>();
  const indexOf = (row: number, column: number) => row * columns + column;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      for (const [dr, dc] of moves) {
        for (const rowSign of [-1, 1]) {
          for (const columnSign of [-1, 1]) {
            const nextRow = row + dr * rowSign;
            const nextColumn = column + dc * columnSign;
            if (
              nextRow < 0 ||
              nextRow >= rows ||
              nextColumn < 0 ||
              nextColumn >= columns
            ) {
              continue;
            }

            const source = indexOf(row, column);
            const target = indexOf(nextRow, nextColumn);
            const edgeKey = `${source}-${target}`;
            if (source < target && !seenEdges.has(edgeKey)) {
              seenEdges.add(edgeKey);
              edges.push([source, target]);
            }
          }
        }
      }
    }
  }

  return createGraphFromEdges(rows * columns, edges, settings);
}

export function createWheelGraph(
  rimCount = 6,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const centerId = "center";
  model.nodes.push(
    createNode({
      id: centerId,
      label: String(model.settings.indexBase),
      order: 0,
      x: 0,
      y: 0,
    }),
  );

  const rimIds: NodeId[] = [];
  for (let index = 0; index < rimCount; index += 1) {
    const id = `r${index}`;
    const point = layoutPoint(index, rimCount);
    rimIds.push(id);
    model.nodes.push(
      createNode({
        id,
        label: String(index + 1 + model.settings.indexBase),
        order: index + 1,
        ...point,
      }),
    );
  }

  let edgeIndex = 0;
  rimIds.forEach((id, index) => {
    addUnitEdge(model, edgeIndex, id, rimIds[(index + 1) % rimIds.length]);
    edgeIndex += 1;
    addUnitEdge(model, edgeIndex, centerId, id);
    edgeIndex += 1;
  });

  return model;
}

export function createLadderGraph(
  rungCount = 4,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const topIds: NodeId[] = [];
  const bottomIds: NodeId[] = [];

  for (let index = 0; index < rungCount; index += 1) {
    const topId = `t${index}`;
    const bottomId = `b${index}`;
    const x = (index - (rungCount - 1) / 2) * 110;
    topIds.push(topId);
    bottomIds.push(bottomId);
    model.nodes.push(
      createNode({
        id: topId,
        label: String(model.nodes.length + model.settings.indexBase),
        order: model.nodes.length,
        x,
        y: -70,
      }),
      createNode({
        id: bottomId,
        label: String(model.nodes.length + 1 + model.settings.indexBase),
        order: model.nodes.length + 1,
        x,
        y: 70,
      }),
    );
  }

  let edgeIndex = 0;
  for (let index = 0; index < rungCount; index += 1) {
    addUnitEdge(model, edgeIndex, topIds[index], bottomIds[index]);
    edgeIndex += 1;

    if (index + 1 < rungCount) {
      addUnitEdge(model, edgeIndex, topIds[index], topIds[index + 1]);
      edgeIndex += 1;
      addUnitEdge(model, edgeIndex, bottomIds[index], bottomIds[index + 1]);
      edgeIndex += 1;
    }
  }

  return model;
}

export function createFanGraph(
  pathNodeCount = 5,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];
  const hub = pathNodeCount;

  for (let index = 0; index < pathNodeCount - 1; index += 1) {
    edges.push([index, index + 1]);
  }

  for (let index = 0; index < pathNodeCount; index += 1) {
    edges.push([hub, index]);
  }

  return createGraphFromEdges(pathNodeCount + 1, edges, settings);
}

export function createFriendshipGraph(
  triangleCount = 3,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let index = 0; index < triangleCount; index += 1) {
    const first = index * 2 + 1;
    const second = first + 1;
    edges.push([0, first], [first, second], [second, 0]);
  }

  return createGraphFromEdges(triangleCount * 2 + 1, edges, settings);
}

export function turanPartSizes(nodeCount: number, partCount: number) {
  return Array.from({ length: partCount }, (_, index) =>
    Math.floor((nodeCount + partCount - index - 1) / partCount),
  );
}

type SizedSampleGraphKind =
  "path" | "cycle" | "complete" | "star" | "tree" | "crown";

export function createSizedSampleGraphModel(
  kind: SizedSampleGraphKind,
  nodeCount: number,
  settings: Partial<GraphSettings>,
) {
  switch (kind) {
    case "path":
      return createPathGraph(nodeCount, settings);
    case "cycle":
      return createCycleGraph(nodeCount, settings);
    case "complete":
      return createCompleteGraph(nodeCount, settings);
    case "star":
      return createStarGraph(Math.max(0, nodeCount - 1), settings);
    case "tree":
      return createTreeGraph(nodeCount, settings);
    case "crown":
      return createExactCrownGraph(nodeCount, settings);
  }
}

function createExactCrownGraph(
  nodeCount: number,
  settings: Partial<GraphSettings>,
) {
  const leftCount = Math.ceil(nodeCount / 2);
  const rightCount = Math.floor(nodeCount / 2);
  const model = createBipartiteGraph(leftCount, rightCount, settings);

  model.edges = model.edges.filter((edge) => {
    const leftIndex = Number(edge.source.slice(1));
    const rightIndex = Number(edge.target.slice(1));

    return leftIndex !== rightIndex;
  });

  return model;
}

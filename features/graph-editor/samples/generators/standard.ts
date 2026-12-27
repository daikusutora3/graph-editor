import {
  layoutPoint,
  withNodePositions,
  addNodes,
  addSampleEdge,
  addSampleNode,
} from "../basic-samples";
import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import type { GraphModel, GraphSettings, NodeId } from "../../core/graph/model";
import {
  bipartitePositions,
  multipartitePositions,
} from "../positions/standard";
import { indexPairs, createGraphFromEdges } from "./construction";

export function createStarGraph(
  leafCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, Math.max(0, leafCount) + 1);
  for (let index = 1; index < ids.length; index += 1) {
    addSampleEdge(model, ids[0], ids[index]);
  }
  return model;
}

export function createCompleteGraph(
  nodeCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(nodeCount, indexPairs(nodeCount), settings);
}

export function createBipartiteGraph(
  leftCount: number,
  rightCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const column = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, index) =>
      addSampleNode(model, prefix + index),
    );
  const leftIds = column(leftCount, "l");
  const rightIds = column(rightCount, "r");

  for (const source of leftIds) {
    for (const target of rightIds) addSampleEdge(model, source, target);
  }
  return withNodePositions(model, bipartitePositions(leftIds, rightIds));
}

export function createCompleteMultipartiteGraph(
  partSizes: number[],
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(
    model,
    partSizes.reduce((sum, size) => sum + size, 0),
  );
  let cursor = 0;
  const parts = partSizes.map((size) => {
    const start = cursor;
    cursor += size;
    return ids.slice(start, cursor);
  });
  for (const [sourcePart, targetPart] of indexPairs(parts.length)) {
    for (const source of parts[sourcePart]) {
      for (const target of parts[targetPart])
        addSampleEdge(model, source, target);
    }
  }
  return withNodePositions(model, multipartitePositions(ids, partSizes));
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
  rimCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const centerId = addSampleNode(model, "center", { x: 0, y: 0 });
  const rimIds = Array.from({ length: rimCount }, (_, index) =>
    addSampleNode(model, `r${index}`, layoutPoint(index, rimCount)),
  );

  rimIds.forEach((id, index) => {
    addSampleEdge(model, id, rimIds[(index + 1) % rimIds.length]);
    addSampleEdge(model, centerId, id);
  });

  return model;
}

export function createLadderGraph(
  rungCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const topIds: NodeId[] = [];
  const bottomIds: NodeId[] = [];

  for (let index = 0; index < rungCount; index += 1) {
    const x = (index - (rungCount - 1) / 2) * 110;
    topIds.push(addSampleNode(model, `t${index}`, { x, y: -70 }));
    bottomIds.push(addSampleNode(model, `b${index}`, { x, y: 70 }));
  }

  for (let index = 0; index < rungCount; index += 1) {
    addSampleEdge(model, topIds[index], bottomIds[index]);

    if (index + 1 < rungCount) {
      addSampleEdge(model, topIds[index], topIds[index + 1]);
      addSampleEdge(model, bottomIds[index], bottomIds[index + 1]);
    }
  }

  return model;
}

export function createFanGraph(
  pathNodeCount: number,
  settings: Partial<GraphSettings>,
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
  triangleCount: number,
  settings: Partial<GraphSettings>,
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

export function createExactCrownGraph(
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

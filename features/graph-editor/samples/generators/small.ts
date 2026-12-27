import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { indexPairs, createGraphFromEdges } from "./construction";

export function createDisconnectedGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
    [
      [-230, 0],
      [-120, 0],
      [-10, 0],
      [145, -95],
      [255, 35],
      [85, 65],
    ],
    [
      [0, 1],
      [1, 2],
      [3, 4],
      [4, 5],
      [5, 3],
    ],
    settings,
  );
}

export function createHouseGraph(settings: Partial<GraphSettings>): GraphModel {
  return createGraphFromEdges(
    [
      [-120, 80],
      [120, 80],
      [120, -70],
      [-120, -70],
      [0, -175],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 2],
    ],
    settings,
  );
}

export function createButterflyGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
    [
      [0, 0],
      [-145, -95],
      [-145, 95],
      [145, -95],
      [145, 95],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
      [0, 3],
      [3, 4],
      [4, 0],
    ],
    settings,
  );
}

export function createDiamondGraph(
  settings: Partial<GraphSettings>,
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

export function createPawGraph(settings: Partial<GraphSettings>): GraphModel {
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

export function createBullGraph(settings: Partial<GraphSettings>): GraphModel {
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

export function createGemGraph(settings: Partial<GraphSettings>): GraphModel {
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
  settings: Partial<GraphSettings>,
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
  spineCount: number,
  settings: Partial<GraphSettings>,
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
  settings: Partial<GraphSettings>,
): GraphModel {
  return createGraphFromEdges(
    8,
    [...indexPairs(4), ...indexPairs(4, 4), [2, 4]],
    settings,
  );
}

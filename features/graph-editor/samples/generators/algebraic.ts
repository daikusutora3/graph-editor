import type { GraphModel, GraphSettings } from "../../core/graph/model";
import {
  indexPairs,
  withNodeLabels,
  createGraphFromEdges,
} from "./construction";

function subsetLabel(values: readonly number[]): string {
  return `{${values.map((value) => String(value + 1)).join(",")}}`;
}

function bitLabels(count: number, width: number): string[] {
  return Array.from({ length: count }, (_, value) =>
    value.toString(2).padStart(width, "0"),
  );
}

export function hammingWeight(value: number): number {
  let count = 0;
  let next = value;

  while (next > 0) {
    count += next & 1;
    next >>= 1;
  }

  return count;
}

function hypercubeEdges(dimension: number) {
  const nodeCount = 2 ** dimension;
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < nodeCount; source += 1) {
    for (let bit = 0; bit < dimension; bit += 1) {
      const target = source ^ (1 << bit);
      if (source < target) {
        edges.push([source, target]);
      }
    }
  }

  return edges;
}

export function createCubeGraph(settings: Partial<GraphSettings>): GraphModel {
  return createGraphFromEdges(
    [
      [-190, -190],
      [190, -190],
      [-190, 190],
      [190, 190],
      [-70, -70],
      [70, -70],
      [-70, 70],
      [70, 70],
    ],
    hypercubeEdges(3),
    settings,
  );
}

export function createHypercubeGraph(
  dimension: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const nodeCount = 2 ** dimension;
  const model = createGraphFromEdges(
    nodeCount,
    hypercubeEdges(dimension),
    settings,
  );
  return withNodeLabels(model, bitLabels(nodeCount, dimension));
}

export function createMycielskiGraph(
  baseCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const edges: Array<readonly [number, number]> = [];
  for (let index = 0; index < baseCount; index += 1) {
    const next = (index + 1) % baseCount;
    edges.push(
      [index, next],
      [index, next + baseCount],
      [next, index + baseCount],
    );
  }

  for (let index = baseCount; index < baseCount * 2; index += 1) {
    edges.push([index, baseCount * 2]);
  }

  const model = createGraphFromEdges(baseCount * 2 + 1, edges, settings);

  return withNodeLabels(model, [
    ...Array.from({ length: baseCount }, (_, index) => `v${index + 1}`),
    ...Array.from({ length: baseCount }, (_, index) => `u${index + 1}`),
    "w",
  ]);
}

// The sample vertices are two-element subsets, adjacent by intersection size.
export function createSubsetGraph(
  setSize: number,
  sharedElements: 0 | 1,
  settings: Partial<GraphSettings>,
): GraphModel {
  const sets = indexPairs(setSize);
  const edges = indexPairs(sets.length).filter(
    ([source, target]) =>
      sets[source].filter((value) => sets[target].includes(value)).length ===
      sharedElements,
  );

  const model = createGraphFromEdges(sets.length, edges, settings);

  return withNodeLabels(model, sets.map(subsetLabel));
}

export function createPaleyGraph(settings: Partial<GraphSettings>): GraphModel {
  const order = 13;
  const residues = new Set([1, 3, 4, 9, 10, 12]);
  const edges = indexPairs(order).filter(([source, target]) =>
    residues.has(target - source),
  );

  const model = createGraphFromEdges(order, edges, settings);

  return withNodeLabels(
    model,
    Array.from({ length: order }, (_, value) => String(value)),
  );
}

export function createClebschGraph(
  settings: Partial<GraphSettings>,
): GraphModel {
  const edges = indexPairs(16).filter(([source, target]) => {
    const distance = hammingWeight(source ^ target);
    return distance === 1 || distance === 4;
  });

  const model = createGraphFromEdges(16, edges, settings);

  return withNodeLabels(model, bitLabels(16, 4));
}

import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { withNodeLabels, createGraphFromEdges } from "./construction";

function subsetLabel(values: number[]): string {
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

function hammingDistance(first: number, second: number): number {
  return hammingWeight(first ^ second);
}

function combinations(size: number, choose: number): number[][] {
  const result: number[][] = [];
  const current: number[] = [];

  function visit(start: number): void {
    if (current.length === choose) {
      result.push([...current]);
      return;
    }

    for (let value = start; value < size; value += 1) {
      current.push(value);
      visit(value + 1);
      current.pop();
    }
  }

  visit(0);
  return result;
}

function intersectionSize(first: number[], second: number[]): number {
  return first.filter((value) => second.includes(value)).length;
}

function areDisjoint(first: number[], second: number[]): boolean {
  return intersectionSize(first, second) === 0;
}

export function createHypercubeGraph(
  dimension = 4,
  settings: Partial<GraphSettings> = {},
): GraphModel {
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

  const model = createGraphFromEdges(nodeCount, edges, settings);

  return withNodeLabels(model, bitLabels(nodeCount, dimension));
}

export function createMycielskiGraph(
  baseCycleNodeCountOrSettings: number | Partial<GraphSettings> = 5,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];
  const baseCycleNodeCount =
    typeof baseCycleNodeCountOrSettings === "number"
      ? baseCycleNodeCountOrSettings
      : 5;
  const actualSettings =
    typeof baseCycleNodeCountOrSettings === "number"
      ? settings
      : baseCycleNodeCountOrSettings;
  const baseCount = Math.max(3, baseCycleNodeCount);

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

  const model = createGraphFromEdges(baseCount * 2 + 1, edges, actualSettings);

  return withNodeLabels(model, [
    ...Array.from({ length: baseCount }, (_, index) => `v${index + 1}`),
    ...Array.from({ length: baseCount }, (_, index) => `u${index + 1}`),
    "w",
  ]);
}

export function createKneserGraph(
  setSizeOrSettings: number | Partial<GraphSettings> = 6,
  subsetSizeOrSettings: number | Partial<GraphSettings> = 2,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const setSize = typeof setSizeOrSettings === "number" ? setSizeOrSettings : 6;
  const subsetSize =
    typeof subsetSizeOrSettings === "number" ? subsetSizeOrSettings : 2;
  const actualSettings =
    typeof setSizeOrSettings === "number"
      ? typeof subsetSizeOrSettings === "number"
        ? settings
        : subsetSizeOrSettings
      : setSizeOrSettings;
  const sets = combinations(setSize, subsetSize);
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < sets.length; source += 1) {
    for (let target = source + 1; target < sets.length; target += 1) {
      if (areDisjoint(sets[source], sets[target])) {
        edges.push([source, target]);
      }
    }
  }

  const model = createGraphFromEdges(sets.length, edges, actualSettings);

  return withNodeLabels(
    model,
    sets.map((set) => subsetLabel(set)),
  );
}

export function createJohnsonGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const sets = combinations(5, 2);
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < sets.length; source += 1) {
    for (let target = source + 1; target < sets.length; target += 1) {
      if (intersectionSize(sets[source], sets[target]) === 1) {
        edges.push([source, target]);
      }
    }
  }

  const model = createGraphFromEdges(sets.length, edges, settings);

  return withNodeLabels(
    model,
    sets.map((set) => subsetLabel(set)),
  );
}

export function createPaleyGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const order = 13;
  const residues = new Set([1, 3, 4, 9, 10, 12]);
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < order; source += 1) {
    for (let target = source + 1; target < order; target += 1) {
      if (residues.has((target - source + order) % order)) {
        edges.push([source, target]);
      }
    }
  }

  const model = createGraphFromEdges(order, edges, settings);

  return withNodeLabels(
    model,
    Array.from({ length: order }, (_, value) => String(value)),
  );
}

export function createClebschGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < 16; source += 1) {
    for (let target = source + 1; target < 16; target += 1) {
      const distance = hammingDistance(source, target);
      if (distance === 1 || distance === 4) {
        edges.push([source, target]);
      }
    }
  }

  const model = createGraphFromEdges(16, edges, settings);

  return withNodeLabels(model, bitLabels(16, 4));
}

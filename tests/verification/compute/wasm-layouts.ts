import { runTask } from "@/features/graph-editor/compute/run-in-slices";
import { tryRustForceLayout } from "@/features/graph-editor/compute/wasm-layouts";
import {
  getRustKernelReady,
  resetRustKernelForTests,
} from "@/features/graph-editor/compute/rust-kernel";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import {
  createForceLayoutTask,
  createForceComponentTask,
} from "@/features/graph-editor/layouts/layout-force";
import { connectedComponents } from "@/features/graph-editor/core/graph/graph-analysis";
import {
  createNodeClearanceTask,
  LAYOUT_NODE_CLEARANCE,
  packPositionGroups,
} from "@/features/graph-editor/layouts/layout-geometry";

import { loadTestKernel } from "../../fixtures/wasm-kernel";
import { layoutPath } from "../../fixtures/layout-topology";
import { disconnectedForceFixture } from "@/tests/fixtures/disconnected-force";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Wasm layouts");
resetRustKernelForTests();
expect(
  !getRustKernelReady(),
  "JavaScript fallback works before Wasm is loaded",
);

function seededEdges(nodeCount: number, seed: number, prefix: string) {
  return Array.from({ length: nodeCount * 2 }, (_, index) => ({
    id: `${prefix}${index}`,
    source: `n${index % nodeCount}`,
    target: `n${(index * 17 + seed) % nodeCount}`,
  }));
}

const graphs: Array<[string, GraphModel]> = [
  ["empty", layoutPath(0)],
  ["single vertex", layoutPath(1)],
  ["chain", layoutPath(30)],
  ["long labels", layoutPath(40, "長いラベル".repeat(12))],
  ["chain 100", layoutPath(100)],
  ["chain 200", layoutPath(200)],
  ["chain 300", layoutPath(300)],
];
for (let seed = 0; seed < 20; seed++) {
  const graph = layoutPath(8 + seed);
  graph.nodes.reverse();
  graph.edges = seededEdges(graph.nodes.length, seed, "e");
  graphs.push([`reordered graph ${seed}`, graph]);
}
const isolated = layoutPath(12);
isolated.edges = [];
graphs.push(["isolated vertices", isolated]);
const disconnected = layoutPath(20);
disconnected.edges = disconnected.edges.filter((edge) => edge.id !== "e9");
graphs.push(["disconnected components", disconnected]);
graphs.push([
  "150 disconnected components with 5000 interleaved reversed edges",
  disconnectedForceFixture(300, 5000),
]);
for (let seed = 0; seed < 8; seed++) {
  const graph = layoutPath(100 + seed * 10);
  graph.edges.push(...seededEdges(graph.nodes.length, seed, "extra"));
  graphs.push([`connected random graph ${seed}`, graph]);
}

const originals = graphs.map(([name, graph]) => ({
  name,
  graph,
  input: JSON.stringify(graph),
  result: runTask(createForceLayoutTask(graph)),
}));
const clearanceFixtures = graphs.map(([name, graph]) => ({
  name,
  nodes: graph.nodes,
  positions: Object.fromEntries(
    graph.nodes.map((node, index) => [
      node.id,
      { x: (index % 7) * 20 - 65.5, y: Math.floor(index / 7) * 24 },
    ]),
  ),
}));
const originalClearance = clearanceFixtures.map(({ nodes, positions }) =>
  runTask(createNodeClearanceTask(positions, nodes)),
);

await loadTestKernel();
expect(getRustKernelReady(), "compiled Rust Wasm has loaded");
const manyComponents = disconnectedForceFixture(300, 5000);
const savedComponents = JSON.stringify(manyComponents);
const NativeSet = globalThis.Set;
let membershipReads = 0;
let manyPositions;
let manySteps = 0;
try {
  globalThis.Set = class CountingSet<T> extends NativeSet<T> {
    override has(value: T) {
      membershipReads++;
      return super.has(value);
    }
  };
  const task = createForceLayoutTask(manyComponents);
  let step;
  do {
    step = task.next();
    manySteps++;
  } while (!step.done);
  manyPositions = step.value;
} finally {
  globalThis.Set = NativeSet;
}
expect(
  membershipReads < 20_000,
  "disconnected force classification does not scan every edge per component",
);
expect(manySteps === 151, "component grouping preserves generator yields");
const referenceGroups = connectedComponents(manyComponents).map((component) => {
  const members = new Set(component);
  const edges = manyComponents.edges
    .filter((edge) => members.has(edge.source) && members.has(edge.target))
    .map((edge) => [edge.source, edge.target] as const);
  return runTask(createForceComponentTask(component, edges));
});
expect(
  JSON.stringify(manyPositions) ===
    JSON.stringify(packPositionGroups(referenceGroups)),
  "classification preserves the established component, edge and vertex order",
);
expect(
  JSON.stringify(manyComponents) === savedComponents,
  "component buckets never mutate the graph",
);
console.log(
  JSON.stringify({ membershipReads, componentGeneratorSteps: manySteps }),
);
const coincident = tryRustForceLayout(
  [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ],
  [[0, 1]],
  [0.25, -0.25],
  124,
);
expect(
  coincident !== null &&
    coincident.every(Number.isFinite) &&
    Math.hypot(
      coincident[0]! - coincident[2]!,
      coincident[1]! - coincident[3]!,
    ) > 1,
  "coincident force seeds separate without zero-distance divisions",
);

let maximumForceDifference = 0;
let exactForceFixtures = 0;
for (const { name, graph, input, result } of originals) {
  const accelerated = runTask(createForceLayoutTask(graph));
  const exact = JSON.stringify(accelerated) === JSON.stringify(result);
  if (exact) exactForceFixtures++;
  const maximumDifference = Math.max(
    0,
    ...Object.keys(result).flatMap((id) => [
      Math.abs(result[id]!.x - accelerated[id]!.x),
      Math.abs(result[id]!.y - accelerated[id]!.y),
    ]),
  );
  maximumForceDifference = Math.max(maximumForceDifference, maximumDifference);
  expect(
    exact,
    `${name}: force coordinates match the JavaScript fallback exactly (${maximumDifference})`,
  );
  expect(
    Object.keys(accelerated).join() === Object.keys(result).join(),
    `${name}: force vertex ordering matches the JavaScript fallback`,
  );
  expect(
    JSON.stringify(runTask(createForceLayoutTask(graph))) ===
      JSON.stringify(accelerated),
    `${name}: Rust force layout is deterministic`,
  );
  expect(JSON.stringify(graph) === input, `${name}: input is not mutated`);
  for (let first = 0; first < graph.nodes.length; first++) {
    const a = accelerated[graph.nodes[first]!.id]!;
    for (let second = first + 1; second < graph.nodes.length; second++) {
      const b = accelerated[graph.nodes[second]!.id]!;
      expect(
        Math.hypot(a.x - b.x, a.y - b.y) >=
          LAYOUT_NODE_CLEARANCE - Math.SQRT2 - 1e-8,
        `${name}: force vertices retain minimum separation`,
      );
    }
  }
}
for (const [index, { name, nodes, positions }] of clearanceFixtures.entries()) {
  const accelerated = runTask(createNodeClearanceTask(positions, nodes));
  const original = originalClearance[index]!;
  expect(
    Object.keys(accelerated).join() === Object.keys(original).join(),
    `${name}: clearance preserves node order`,
  );
  for (const id of Object.keys(original)) {
    expect(
      Math.abs(accelerated[id]!.x - original[id]!.x) < 1e-8 &&
        Math.abs(accelerated[id]!.y - original[id]!.y) < 1e-8,
      `${name}: capsule clearance matches for ${id}`,
    );
  }
}
resetRustKernelForTests();
console.log(
  JSON.stringify({
    exactForceFixtures,
    forceFixtures: originals.length,
    maximumForceDifference,
  }),
);
finish();

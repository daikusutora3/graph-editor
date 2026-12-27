import { pathToFileURL } from "node:url";

import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import * as currentAnalysis from "@/features/graph-editor/core/graph/graph-analysis";
import {
  layoutBfs,
  layoutRadial,
  layoutTree,
} from "@/features/graph-editor/layouts/layout-traversal";
import {
  layoutBipartite,
  layoutDag,
  layoutScc,
} from "@/features/graph-editor/layouts/layout-layered";
import { runTask } from "@/features/graph-editor/compute/run-in-slices";
import { createForceLayoutTask } from "@/features/graph-editor/layouts/layout-force";
import { directedTopology } from "../../fixtures/layout-topology";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import { argument } from "../cli";

const currentLayouts = {
  layoutBfs,
  layoutBipartite,
  layoutDag,
  layoutForce: (model: GraphModel) => runTask(createForceLayoutTask(model)),
  layoutRadial,
  layoutScc,
  layoutTree,
};

const referenceDir = argument("--reference-dir");
const analysis: typeof currentAnalysis = referenceDir
  ? await import(pathToFileURL(`${referenceDir}/graph-analysis.ts`).href)
  : currentAnalysis;
const layouts: typeof currentLayouts = referenceDir
  ? await import(pathToFileURL(`${referenceDir}/layout-algorithms.ts`).href)
  : currentLayouts;
const iterations = 7;
const { measure, metrics } = createMeasurements(iterations);
const isolated = directedTopology(1000, []);
const denseDag = directedTopology(
  1000,
  Array.from({ length: 5000 }, (_, index) => [
    index % 500,
    500 + ((index * 73 + Math.floor(index / 500)) % 500),
  ]),
);
const path = directedTopology(
  1000,
  Array.from({ length: 999 }, (_, index) => [index, index + 1]),
);

for (const [name, graph] of [
  ["isolated 1000", isolated],
  ["wide DAG 1000/5000", denseDag],
  ["path 1000", path],
] as const) {
  measure(`${name} DAG predicate`, () => analysis.isDirectedAcyclic(graph));
  measure(`${name} SCC`, () => analysis.stronglyConnectedComponents(graph));
  measure(`${name} BFS`, () => layouts.layoutBfs(graph));
  measure(`${name} DAG layout`, () => layouts.layoutDag(graph));
}

for (const count of [20, 100, 200, 300]) {
  const graph = directedTopology(count, [
    ...Array.from({ length: count - 1 }, (_, index): [number, number] => [
      index,
      index + 1,
    ]),
    ...Array.from({ length: count }, (_, index): [number, number] => [
      index,
      (index * 31 + 1) % count,
    ]),
  ]);
  measure(`force ${count}`, () => layouts.layoutForce(graph));
}

const randomized = Array.from({ length: 100 }, (_, seed) =>
  randomFixture(seed),
);
measure("100 random/reordered/disconnected/root contracts", () =>
  randomized.map((graph, seed) => {
    const root = graph.nodes[seed % graph.nodes.length]?.id;
    return {
      connected: analysis.connectedComponents(graph),
      stronglyConnected: analysis.stronglyConnectedComponents(graph),
      bipartite: analysis.isBipartite(graph),
      forest: analysis.isForest(graph),
      dag: analysis.isDirectedAcyclic(graph),
      bfs: layouts.layoutBfs(graph, root),
      tree: layouts.layoutTree(graph, root),
      bipartiteLayout: layouts.layoutBipartite(graph),
      scc: layouts.layoutScc(graph),
      dagLayout: layouts.layoutDag(graph),
      radial: layouts.layoutRadial(graph, root),
    };
  }),
);
measure("20 random force contracts", () =>
  randomized.slice(0, 20).map((graph) => layouts.layoutForce(graph)),
);

if (reportMetrics({ iterations, metrics }).changed) process.exitCode = 1;

function randomFixture(seed: number) {
  let state = seed + 1;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const count = 4 + (seed % 27);
  const graph = directedTopology(
    count,
    Array.from({ length: count * 2 }, () => [
      Math.floor(random() * (count + 1)),
      Math.floor(random() * (count + 1)),
    ]),
  );
  graph.settings.directed = seed % 3 !== 0;
  graph.nodes = graph.nodes
    .map((node) => ({ ...node, order: Math.floor(random() * count) }))
    .toReversed();
  return graph;
}

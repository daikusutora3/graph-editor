import { withRustKernelSuppressed } from "@/features/graph-editor/compute/rust-kernel";
import type {
  GraphEdge,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";
import { createLoopGroupRoutingTask } from "@/features/graph-editor/core/layout/edge-routing-loops";
import { loopHitsNode } from "@/features/graph-editor/core/layout/loop-geometry";
import { createLoopObstacles } from "@/features/graph-editor/core/layout/loop-obstacles";

import { loadTestKernel } from "../../fixtures/wasm-kernel";
import { routingOptions } from "../../fixtures/route-examples";
import { outputSignature } from "../../fixtures/signatures";
import referenceContracts from "@/tests/fixtures/loop-placement-contracts.json";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Loop preparation");
const obstacle = {
  id: "obstacle",
  order: 0,
  label: "",
  x: 0,
  y: 0,
  measuredWidth: 88,
};
expect(
  !loopHitsNode(
    [
      { x: 38, y: 24 },
      { x: -50, y: 0 },
      { x: 0, y: -30 },
    ],
    obstacle,
    30,
  ),
  "touching the rounded corner or either axis at clearance is not a hit",
);
expect(
  loopHitsNode(
    [
      { x: 50, y: 50 },
      { x: -37.99, y: -24 },
    ],
    obstacle,
    30,
  ),
  "one sample inside the rounded corner is enough to count the obstacle",
);
const tallObstacle = { ...obstacle, measuredHeight: 68 };
expect(
  !loopHitsNode([{ x: 0, y: 40 }], tallObstacle, 30) &&
    loopHitsNode([{ x: 0, y: 39.99 }], tallObstacle, 30),
  "measured node height adjusts the clearance without relaxing the strict threshold",
);
// One run crosses two batches. The final nodes test unequal widths, heights,
// the side caps, and equal heights with a gap between widely spaced samples.
for (const shift of [0, 1e9, -1e9, 1e20]) {
  const nodes = Array.from({ length: 102 }, (_, index) => ({
    ...obstacle,
    x: shift + (index < 34 ? 0 : index % 23),
    y: shift + (index < 34 ? 0 : 1),
    measuredWidth: index < 34 ? 88 : index < 76 ? 540 : 80,
    measuredHeight: index < 100 ? 48 : 68,
  }));
  const work = makeOptions().work;
  work.stableNodes = true;
  const count = createLoopObstacles(nodes, work)!;
  for (const points of [
    [
      [38, 24],
      [-50, 0],
      [0, -30],
    ],
    [
      [-37.99, -24],
      [360, 120],
    ],
    [
      [0, -50],
      [0, 50],
    ],
    [
      [0, -50],
      [0, 50],
      [0, 0],
    ],
    [
      [49, 0],
      [51, 0],
    ],
    [
      [0, 40],
      [0, 40.1],
    ],
  ] as const) {
    const samples = points.map(([x, y]) => ({ x: shift + x, y: shift + y }));
    const expected = nodes.filter((node) =>
      samples.some((point) => {
        const span = Math.max(
          0,
          (node.measuredWidth - node.measuredHeight) / 2,
        );
        const dx = Math.max(0, Math.abs(node.x - point.x) - span);
        return (
          Math.hypot(dx, node.y - point.y) < 30 + (node.measuredHeight - 48) / 2
        );
      }),
    ).length;
    work.units = 0;
    work.yieldAt = samples.length * 12 + 1;
    const task = count(samples);
    let step = task.next();
    const trace: number[] = [];
    while (!step.done) {
      trace.push(work.units / samples.length);
      if (work.units >= work.yieldAt!) work.yieldAt = undefined;
      step = task.next();
    }
    expect(
      step.value === expected &&
        work.units === nodes.length * samples.length &&
        trace.join(",") === "0,13,32,64,96",
      "shared obstacle hits agree with the full distance scan and resume on the original batch boundaries",
    );
  }
}
await loadTestKernel();
let fixtures = 0;
for (const count of [1, 2, 8, 32, 64, 128]) {
  for (const wide of [false, true]) {
    for (const labels of [false, true]) {
      const graph = fixture(count, wide, labels, false);
      compare(graph, "plain group");
    }
  }
}
for (const translation of [0, 1e9, 1e20])
  for (const manual of [false, true]) {
    const graph = fixture(8, true, true, manual);
    for (const node of graph.nodes) {
      node.x += translation;
      node.y -= translation;
    }
    compare(graph, "translated manual/automatic group");
  }
for (const mutating of [true, false]) {
  compare(
    fixture(32, true, true, true),
    "source width mutation",
    mutating ? "width" : undefined,
  );
}
for (const cached of [true, false])
  compare(
    fixture(8, true, true, false),
    "label mutation at a yield",
    "label",
    cached,
  );
expect(
  fixtures === referenceContracts.length,
  "all recorded baseline fixtures must run",
);
let stableFixtures = 0;
for (const count of [2, 8, 128, 512]) {
  for (const labels of ["none", "mixed", "all"] as const) {
    const graph = immutableFixture(count, labels);
    const legacy = drain(structuredClone(graph));
    const stable = drain(graph, undefined, true, true);
    expect(
      JSON.stringify(stable.routes) === JSON.stringify(legacy.routes) &&
        stable.units === legacy.units,
      `${labels} ${count}: stable labels retain ordered routes, statuses and work units`,
    );
    verifyScheduling(stable, `${labels} ${count}`);
    stableFixtures++;
  }
}
for (const count of [2000, 2001, 5000]) {
  const graph = immutableFixture(count, "none");
  const stable = drain(graph, undefined, true, true);
  const pairUnits = count * count <= 4_000_000 ? (count * (count - 1)) / 2 : 0;
  expect(
    stable.units === 1 + 24 * (2 * count + pairUnits),
    `unlabeled ${count}: retain the original pair-budget threshold and accounting`,
  );
  expect(
    stable.trace.length < count * 64,
    `unlabeled ${count}: no per-pair generator expansion`,
  );
  verifyScheduling(stable, `unlabeled ${count}`);
  stableFixtures++;
}
const cancellable = immutableFixture(2000, "none");
const cancellationOptions = makeOptions();
cancellationOptions.work.stableLabels = true;
const cancellationTask = createLoopGroupRoutingTask(
  cancellable.source,
  cancellable.nodes,
  cancellable.edges,
  cancellationOptions,
);
let cancellationStep = cancellationTask.next();
while (!cancellationStep.done && cancellationOptions.work.units < 25_000)
  cancellationStep = cancellationTask.next();
expect(
  !cancellationStep.done,
  "the large group remains cancellable at the budget",
);
expect(
  cancellationOptions.work.units <= 25_000 + 4096,
  "a synchronous budget checkpoint cannot charge an entire group at once",
);
cancellationTask.return(new Map());
const stoppedUnits = cancellationOptions.work.units;
expect(
  cancellationTask.next().done === true &&
    cancellationOptions.work.units === stoppedUnits,
  "cancelled loop work never resumes",
);
console.log(JSON.stringify({ fixtures, stableFixtures }));
finish();

function compare(
  graph: ReturnType<typeof fixture>,
  context: string,
  mutate?: "width" | "label",
  cacheLabels = true,
) {
  const saved = JSON.stringify(graph);
  const expected = withRustKernelSuppressed(() =>
    drain(structuredClone(graph), mutate, cacheLabels),
  );
  const actual = drain(graph, mutate, cacheLabels);
  expect(
    outputSignature(actual) === referenceContracts[fixtures],
    `${context}: original ordered routes and complete work/yield trace`,
  );
  expect(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${context}: JS/Rust obstacle backends agree`,
  );
  if (!mutate)
    expect(
      JSON.stringify(graph) === saved,
      `${context}: no persistent graph mutation`,
    );
  if (!mutate) {
    const stable = drain(structuredClone(graph), undefined, cacheLabels, true);
    expect(
      JSON.stringify(stable.routes) === JSON.stringify(actual.routes) &&
        stable.units === actual.units,
      `${context}: immutable-label scheduling retains results and accounting`,
    );
    verifyScheduling(stable, context);
  }
  fixtures++;
}

function drain(
  graph: ReturnType<typeof fixture>,
  mutate?: "width" | "label",
  cacheLabels = true,
  stableLabels = false,
) {
  const options = makeOptions();
  if (!cacheLabels) delete options.work.labelSizes;
  if (stableLabels) {
    options.work.stableLabels = true;
    options.work.stableNodes = true;
  }
  const task = createLoopGroupRoutingTask(
    graph.source,
    graph.nodes,
    graph.edges,
    options,
  );
  const trace: number[] = [];
  let step = task.next();
  while (!step.done) {
    trace.push(options.work.units);
    if (mutate === "width" && trace.length === 50)
      graph.source.measuredWidth = 48;
    if (mutate === "width" && trace.length === 200)
      graph.source.measuredWidth = 188;
    if (mutate === "label" && trace.length === 20)
      graph.edges[0]!.label = "a wider changed loop label";
    if (mutate === "label" && trace.length === 50) graph.edges[1]!.label = "";
    if (mutate === "label" && trace.length === 200)
      graph.edges[1]!.label = "a changed label after scoring starts";
    step = task.next();
  }
  return { routes: [...step.value], trace, units: options.work.units };
}

function verifyScheduling(result: ReturnType<typeof drain>, context: string) {
  const units = [0, ...result.trace, result.units];
  expect(
    units.every(
      (value, index) =>
        index === 0 ||
        (value >= units[index - 1]! && value - units[index - 1]! <= 4096),
    ),
    `${context}: work advances monotonically in bounded resumable chunks`,
  );
}

function immutableFixture(count: number, labels: "none" | "mixed" | "all") {
  const graph = fixture(count, true, true, false);
  for (const [index, edge] of graph.edges.entries())
    if (labels === "none" || (labels === "mixed" && index % 3 !== 0)) {
      delete edge.label;
      delete edge.weight;
    }
  return graph;
}

function fixture(
  count: number,
  wide: boolean,
  labels: boolean,
  manual: boolean,
) {
  const source = {
    id: "source",
    order: 0,
    label: wide ? "wide" : "",
    measuredWidth: wide ? 240 : 48,
    x: 0,
    y: 0,
  };
  const nodes: GraphNode[] = [source];
  if (manual)
    nodes.push(
      ...Array.from({ length: 32 }, (_, index) => ({
        id: `n${index}`,
        order: index + 1,
        label: index % 2 ? "" : "wide obstacle label",
        x: Math.cos(index * 0.31) * 120,
        y: Math.sin(index * 0.31) * 120,
      })),
    );
  const edges: GraphEdge[] = Array.from({ length: count }, (_, index) => ({
    id: `loop${count - index}`,
    source: "source",
    target: "source",
    ...(labels
      ? { label: index % 2 ? "long loop label" : "1" }
      : { label: "", weight: "1" }),
    ...(manual && index === 0
      ? { routing: { loopDirectionDeg: 15, loopSweepDeg: 50 } }
      : {}),
  }));
  return { source, nodes, edges };
}

function makeOptions() {
  return routingOptions({
    work: { units: 0, samples: new Map(), labelSizes: new Map() },
    candidateBowPx: [],
  });
}

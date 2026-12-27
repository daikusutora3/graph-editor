import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  withRustKernelDiagnostics,
  type RustKernelCalls,
} from "@/features/graph-editor/compute/rust-kernel";
import { createForceLayoutTask } from "@/features/graph-editor/layouts/layout-force";

import { loadTestKernel } from "../../fixtures/wasm-kernel";
import { outputSignature } from "../../fixtures/signatures";
import { disconnectedForceFixture } from "../../fixtures/disconnected-force";
import { argument } from "../cli";
import {
  assertSameWork,
  readBaseline,
  saveReport,
  type TaskWork,
} from "../report";
import { upperMedian } from "../statistics";

const PASSES = 9;
const WARMUPS = 2;
const RUNS_PER_PASS = 10;
type Metric = TaskWork & {
  nodeCount: number;
  edgeCount: number;
  medianMs: number;
};
const modulePath = argument("--module");
const createTask: typeof createForceLayoutTask = modulePath
  ? (await import(pathToFileURL(resolve(modulePath)).href))
      .createForceLayoutTask
  : createForceLayoutTask;
const baseline = readBaseline<Metric>();
await loadTestKernel();
const metrics: Metric[] = [];
for (const nodeCount of [100, 300]) {
  const graph = disconnectedForceFixture(nodeCount, 5000);
  const saved = JSON.stringify(graph);
  const times: number[] = [];
  const signatures = new Set<string>();
  const stepCounts = new Set<number>();
  const kernels: RustKernelCalls = {};
  for (let pass = 0; pass < PASSES; pass++) {
    const started = performance.now();
    let result;
    for (let run = 0; run < RUNS_PER_PASS; run++) {
      result =
        pass === 0 && run === 0
          ? withRustKernelDiagnostics(kernels, finishTask)
          : finishTask();
    }
    const elapsed = (performance.now() - started) / RUNS_PER_PASS;
    if (pass >= WARMUPS) times.push(elapsed);
    stepCounts.add(result!.steps);
    signatures.add(outputSignature(result!.positions));
  }
  assert.equal(
    JSON.stringify(graph),
    saved,
    "benchmark leaves input untouched",
  );
  assert.equal(signatures.size, 1, "all passes preserve coordinates and order");
  assert.equal(stepCounts.size, 1, "all passes preserve generator scheduling");
  assert.equal(
    kernels.force_layout,
    nodeCount / 2,
    "Rust runs every component",
  );
  const metric: Metric = {
    nodeCount,
    edgeCount: graph.edges.length,
    medianMs: upperMedian(times),
    steps: [...stepCounts][0]!,
    signature: [...signatures][0]!,
    kernels,
  };
  const before = baseline?.find((item) => item.nodeCount === nodeCount);
  if (before) assertSameWork(metric, before);
  metrics.push(metric);
  console.log(
    JSON.stringify({
      ...metric,
      ...(before ? { beforeMs: before.medianMs } : {}),
    }),
  );

  function finishTask() {
    const task = createTask(graph);
    let steps = 0;
    let step;
    do {
      step = task.next();
      steps++;
    } while (!step.done);
    return { positions: step.value, steps };
  }
}
saveReport({
  passes: PASSES,
  warmups: WARMUPS,
  runsPerPass: RUNS_PER_PASS,
  metrics,
});

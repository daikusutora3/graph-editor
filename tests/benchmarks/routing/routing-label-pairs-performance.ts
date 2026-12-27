import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

import {
  withRustKernelDiagnostics,
  type RustKernelCalls,
} from "@/features/graph-editor/compute/rust-kernel";
import { createEdgeRoutingTask } from "@/features/graph-editor/core/layout/edge-routing";

import { kernelFile, loadTestKernel } from "../../fixtures/wasm-kernel";
import { fileIdentity, outputSignature } from "../../fixtures/signatures";
import { finishTaskWithSteps } from "../../fixtures/finish-task";
import { routingFixture } from "../../fixtures/routing-benchmarks";
import { optionalPath } from "../cli";
import { runAlternatingPair } from "../measurements";
import { assertSameWork, saveReport } from "../report";
import { upperMedian } from "../statistics";

const PASSES = 15;
const WARMUPS = 5;
// Use prepare-routing-snapshot-comparison.mjs for comparisons across revisions.
// Separate checkouts otherwise load independent kernel state and diagnostics.
const modulePath = optionalPath("--module");
const createCurrentTask: typeof createEdgeRoutingTask = modulePath
  ? (await import(pathToFileURL(modulePath).href)).createEdgeRoutingTask
  : createEdgeRoutingTask;
const referencePath = optionalPath("--reference");
const reference: typeof createEdgeRoutingTask | undefined = referencePath
  ? (await import(pathToFileURL(referencePath).href)).createEdgeRoutingTask
  : undefined;
await loadTestKernel();
const provenance = {
  environment: `Bun ${process.versions.bun}; CPU routing tasks with one shared Rust kernel; excludes browser scheduling and paint`,
  ...(referencePath ? { reference: fileIdentity(referencePath) } : {}),
  current: fileIdentity(
    modulePath ??
      new URL(
        "../../../features/graph-editor/core/layout/edge-routing.ts",
        import.meta.url,
      ),
  ),
  scoring: fileIdentity(
    new URL(
      "../../../features/graph-editor/core/layout/edge-routing-scoring.ts",
      import.meta.url,
    ),
  ),
  snapshot: fileIdentity(
    new URL(
      "../../../features/graph-editor/compute/wasm-routing.ts",
      import.meta.url,
    ),
  ),
  wasm: fileIdentity(kernelFile),
};
console.log(JSON.stringify(provenance));
const results = [];
for (const [name, nodeCount, edgeCount, labels, parallel, sparse] of [
  ["unlabelled dense", 150, 220, false, false, false],
  ["labelled small", 40, 55, true, false, false],
  ["labelled dense", 100, 150, true, false, false],
  ["labelled parallel", 100, 300, true, true, false],
  ["sparse", 1000, 400, true, false, true],
  ["one edge", 1000, 1, true, false, true],
] as const) {
  const graph = routingFixture(nodeCount, edgeCount, {
    parallel,
    labels,
    sparseColumns: sparse ? 32 : undefined,
  });
  const saved = JSON.stringify(graph);
  const current: number[] = [];
  const previous: number[] = [];
  let sample;
  for (let pass = 0; pass < PASSES; pass++) {
    const measure = (
      createTask: typeof createEdgeRoutingTask,
      times: number[],
    ) => {
      const kernels: RustKernelCalls = {};
      const started = performance.now();
      const { routes, steps } = withRustKernelDiagnostics(kernels, () => {
        const completed = finishTaskWithSteps(
          createTask(graph, { mode: "quality" }),
        );
        return { routes: [...completed.value], steps: completed.steps };
      });
      const elapsed = performance.now() - started;
      if (pass >= WARMUPS) times.push(elapsed);
      return { steps, kernels, signature: outputSignature(routes) };
    };
    const [actual, expected] = runAlternatingPair(
      pass,
      () => measure(createCurrentTask, current),
      () => reference && measure(reference, previous),
    );
    if (expected) assertSameWork(actual, expected);
    if (sample) assertSameWork(actual, sample);
    sample = actual;
  }
  assert.equal(
    JSON.stringify(graph),
    saved,
    "routing leaves source graph unchanged",
  );
  const result = {
    name,
    medianMs: upperMedian(current),
    ...(previous.length
      ? {
          beforeMedianMs: upperMedian(previous),
          speedup: upperMedian(previous) / upperMedian(current),
        }
      : {}),
    ...sample,
  };
  results.push(result);
  console.log(JSON.stringify(result));
}
saveReport({ ...provenance, passes: PASSES, warmups: WARMUPS, results });

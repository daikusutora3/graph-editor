import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { RUST_KERNEL_URL } from "@/features/graph-editor/compute/kernel-asset";
import { initializeRustKernelFromBytes } from "@/features/graph-editor/compute/rust-kernel";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createEdgeRoutingTask } from "@/features/graph-editor/core/layout/edge-routing";
import { outputSignature } from "../../fixtures/signatures";
import {
  mixedRoutingGraph,
  routingGrid,
  routingFixture,
} from "../../fixtures/routing-benchmarks";
import { optionalPath } from "../cli";
import { upperMedian } from "../statistics";
import { initializeCheckout } from "./checkout";

type Backend = { name: string; route: typeof createEdgeRoutingTask };
const backends: Backend[] = [];
const root = optionalPath("--baseline-root");
if (root) {
  const base = await initializeCheckout(root);
  const routing: typeof import("@/features/graph-editor/core/layout/edge-routing") =
    await import(pathToFileURL(`${base}/core/layout/edge-routing.ts`).href);
  backends.push({ name: "before", route: routing.createEdgeRoutingTask });
}
await initializeRustKernelFromBytes(
  readFileSync(`${process.cwd()}/public${RUST_KERNEL_URL}`),
);
backends.push({ name: "after", route: createEdgeRoutingTask });

const fixtures: [string, GraphModel][] = [
  ["quality 40/55", mixedRoutingGraph(40, 55)],
  ["sparse valid 1000/400", routingGrid()],
  ["dense 150/220", routingFixture(150, 220)],
  ["parallel 100/300", routingFixture(100, 300, { parallel: true })],
  ["dense one edge 1000/1", mixedRoutingGraph(1000, 1)],
];

function measureRouting(backend: Backend, model: GraphModel) {
  const started = performance.now();
  const task = backend.route(model, { mode: "quality" });
  let step: ReturnType<typeof task.next>;
  let steps = 0;
  let maximumSlice = 0;
  do {
    const sliceStarted = performance.now();
    step = task.next();
    steps++;
    while (!step.done && performance.now() - sliceStarted < SLICE_MS) {
      step = task.next();
      steps++;
    }
    maximumSlice = Math.max(maximumSlice, performance.now() - sliceStarted);
  } while (!step.done);
  const elapsed = performance.now() - started;
  const signature = outputSignature(step.value);
  return { elapsed, maximumSlice, signature, steps };
}

function compareRouting(name: string, model: GraphModel) {
  let signature: string | undefined;
  let pass = 0;

  // A handful of fast runs can fall within a single JIT or GC cycle.
  // Both backends take the same number of turns, alternating the first slot.
  function collect(minimum: number) {
    const samples = new Map<
      string,
      { elapsed: number; times: number[]; slices: number[]; steps: number }
    >();
    for (let count = 0; count < 64; count++, pass++) {
      if (
        count >= minimum &&
        [...samples.values()].every((s) => s.elapsed >= 100)
      )
        break;
      for (let slot = 0; slot < backends.length; slot++) {
        const backend = backends[(slot + pass) % backends.length]!;
        const result = measureRouting(backend, model);
        signature ??= result.signature;
        if (signature !== result.signature)
          throw new Error(
            `${name}: routing results differ across runs/backends`,
          );
        const sample = samples.get(backend.name) ?? {
          elapsed: 0,
          times: [],
          slices: [],
          steps: result.steps,
        };
        sample.elapsed += result.elapsed;
        sample.times.push(result.elapsed);
        sample.slices.push(result.maximumSlice);
        samples.set(backend.name, sample);
      }
    }
    return samples;
  }

  const warmup = collect(5);
  const samples = collect(11);
  const before = samples.get("before");
  const after = samples.get("after")!;
  return {
    name,
    warmupPasses: warmup.get("after")!.times.length,
    measuredPasses: after.times.length,
    ...(before
      ? {
          beforeFirstMs: warmup.get("before")!.times[0],
          beforeMs: upperMedian(before.times),
          speedup: upperMedian(before.times) / upperMedian(after.times),
          beforeMedianMaxSliceMs: upperMedian(before.slices),
          beforeSteps: before.steps,
        }
      : {}),
    afterFirstMs: warmup.get("after")!.times[0],
    afterMs: upperMedian(after.times),
    afterMedianMaxSliceMs: upperMedian(after.slices),
    afterSteps: after.steps,
    signature,
    sameOutput: true,
  };
}

for (const [name, model] of fixtures)
  console.log(JSON.stringify(compareRouting(name, model)));

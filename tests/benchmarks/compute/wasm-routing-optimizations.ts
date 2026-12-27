import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { RUST_KERNEL_URL } from "@/features/graph-editor/compute/kernel-asset";
import { initializeRustKernelFromBytes } from "@/features/graph-editor/compute/rust-kernel";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createEdgeRoutingTask } from "@/features/graph-editor/core/layout/edge-routing";
import { outputSignature } from "../../fixtures/signatures";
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
  ["quality 40/55", mixedGraph(40, 55)],
  ["sparse valid 1000/400", sparseGraph()],
  ["dense 150/220", denseGraph(150, 220)],
  ["parallel 100/300", denseGraph(100, 300, true)],
  ["dense one edge 1000/1", mixedGraph(1000, 1)],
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

function mixedGraph(nodeCount: number, edgeCount: number): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      id: `n${i}`,
      order: i,
      label: i % 5 === 0 ? "long vertex label" : String(i),
      x: i < 2 ? i * 440 - 220 : ((i * 73) % 600) - 300,
      y: i < 2 ? 0 : ((i * 137) % 400) - 200,
    })),
    edges: Array.from({ length: edgeCount }, (_, i) => ({
      id: `e${i}`,
      source: `n${(i * 2) % nodeCount}`,
      target: `n${(i * 2 + 1) % nodeCount}`,
      label: "edge label",
      ...(i === 0 ? {} : { routing: { bowPx: i % 2 === 0 ? 128 : -128 } }),
    })),
  };
}

function sparseGraph(): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: 1000 }, (_, i) => ({
      id: `n${i}`,
      order: i,
      label: String(i),
      x: i < 500 ? (i % 25) * 120 : 10000 + (i % 25) * 120,
      y: Math.floor(i / 25) * 120,
    })),
    edges: Array.from({ length: 500 }, (_, i) => [
      ...(i % 25 < 24
        ? [{ id: `h${i}`, source: `n${i}`, target: `n${i + 1}` }]
        : []),
      ...(i < 475
        ? [{ id: `v${i}`, source: `n${i}`, target: `n${i + 25}` }]
        : []),
    ])
      .flat()
      .slice(0, 400),
  };
}

function denseGraph(
  nodeCount: number,
  edgeCount: number,
  parallel = false,
): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      id: `n${i}`,
      order: i,
      label: i % 5 === 0 ? "long vertex label" : String(i),
      x: ((i * 73) % 400) - 200,
      y: ((i * 137) % 280) - 140,
    })),
    edges: Array.from({ length: edgeCount }, (_, i) => ({
      id: `e${i}`,
      source: `n${parallel ? i % 20 : (i * 7) % nodeCount}`,
      target: `n${parallel ? (i % 20) + 1 : (i * 7 + 1) % nodeCount}`,
    })),
  };
}

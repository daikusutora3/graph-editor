/* oxlint-disable no-await-in-loop -- Versions load their own kernel instances before isolated timing. */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { RUST_KERNEL_URL } from "@/features/graph-editor/compute/kernel-asset";
import { initializeRustKernelFromBytes } from "@/features/graph-editor/compute/rust-kernel";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createEdgeRoutingTask } from "@/features/graph-editor/core/layout/edge-routing";
import { argument, optionalPath } from "../cli";
import { upperMedian } from "../statistics";
import { initializeCheckout } from "./checkout";

type Backend = { name: string; route: typeof createEdgeRoutingTask };
const backends: Backend[] = [];
for (const [flag, name] of [
  ["--baseline-root", "before"],
  ["--js-root", "JS preparation"],
] as const) {
  const root = optionalPath(flag);
  if (!root) continue;
  const base = await initializeCheckout(root);
  const routing: typeof import("@/features/graph-editor/core/layout/edge-routing") =
    await import(pathToFileURL(`${base}/core/layout/edge-routing.ts`).href);
  backends.push({ name, route: routing.createEdgeRoutingTask });
}
await initializeRustKernelFromBytes(
  readFileSync(optionalPath("--kernel") ?? `public${RUST_KERNEL_URL}`),
);
backends.push({ name: "optimized preparation", route: createEdgeRoutingTask });

const reports: unknown[] = [];
const workloads = [
  ...[2, 8, 32, 64, 128].flatMap((count) =>
    [0, 64].map((obstacles) => ({ count, obstacles, labels: "all" as const })),
  ),
  ...[128, 512, 2000, 2001].map((count) => ({
    count,
    obstacles: 0,
    labels: "none" as const,
  })),
  ...[512, 2000].map((count) => ({
    count,
    obstacles: 0,
    labels: "all" as const,
  })),
  { count: 512, obstacles: 0, labels: "mixed" as const },
];
for (const { count, obstacles, labels } of workloads) {
  const graph = fixture(count, obstacles, labels);
  const samples = new Map<
    string,
    {
      times: number[];
      maxSlices: number[];
      steps: number;
      routeHash: string;
    }
  >();
  let expected: string | undefined;
  for (let pass = 0; pass < 10; pass++)
    for (let slot = 0; slot < backends.length; slot++) {
      const backend = backends[(slot + pass) % backends.length]!;
      const task = backend.route(graph, { mode: "quality" });
      const started = performance.now();
      let step = task.next();
      let steps = 1,
        maxSlice = 0;
      while (!step.done) {
        const sliceStarted = performance.now();
        do {
          step = task.next();
          steps++;
        } while (!step.done && performance.now() - sliceStarted < 4);
        maxSlice = Math.max(maxSlice, performance.now() - sliceStarted);
      }
      const elapsed = performance.now() - started;
      const routeHash = createHash("sha256")
        .update(JSON.stringify([...step.value]))
        .digest("hex");

      const signature = routeHash;
      expected ??= signature;
      if (signature !== expected)
        throw new Error(
          `loops ${count}/${obstacles}/${labels}: ordered outputs differ`,
        );
      if (pass < 3) continue;
      const sample = samples.get(backend.name) ?? {
        times: [],
        maxSlices: [],
        steps,
        routeHash,
      };
      sample.times.push(elapsed);
      sample.maxSlices.push(maxSlice);
      samples.set(backend.name, sample);
    }
  const report = {
    name: `loops ${count}, obstacles ${obstacles}, labels ${labels}`,
    measurements: Object.fromEntries(
      [...samples].map(([name, sample]) => [
        name,
        {
          medianMs: upperMedian(sample.times),
          medianMaxSliceMs: upperMedian(sample.maxSlices),
          steps: sample.steps,
          routeHash: sample.routeHash,
        },
      ]),
    ),
    sameOutput: true,
  };
  reports.push(report);
  console.log(JSON.stringify(report));
}

const outputPath = argument("--output");
if (outputPath)
  writeFileSync(outputPath, JSON.stringify(reports, null, 2) + "\n");

function fixture(
  count: number,
  obstacles: number,
  labels: "none" | "mixed" | "all",
): GraphModel {
  const nodes = [
    { id: "source", order: 0, label: "wide", measuredWidth: 240, x: 0, y: 0 },
    ...Array.from({ length: obstacles }, (_, index) => ({
      id: `n${index}`,
      order: index + 1,
      label: "",
      measuredWidth: 48,
      x: Math.cos(index * 0.37) * 130,
      y: Math.sin(index * 0.37) * 130,
    })),
  ];
  return {
    ...createEmptyGraphModel({
      autoEdgeRouting: true,
      allowSelfLoops: true,
      allowMultiEdges: true,
    }),
    nodes,
    edges: Array.from({ length: count }, (_, index) => ({
      id: `loop${index}`,
      source: "source",
      target: "source",
      ...(labels === "all" || (labels === "mixed" && index % 3 === 0)
        ? { label: index % 2 ? "long loop label" : "1" }
        : {}),
    })),
  };
}

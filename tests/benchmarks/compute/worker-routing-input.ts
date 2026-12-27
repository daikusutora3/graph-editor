import assert from "node:assert/strict";
import { withMeasuredNodeGeometry } from "@/features/graph-editor/adapters/browser/node-geometry";
import { restoreRoutingInteractionNodes } from "@/features/graph-editor/compute/routing-interaction";
import type { ComputeJob } from "@/features/graph-editor/compute/worker-protocol";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { previousRoutingMeta } from "../../fixtures/routing-benchmarks";
import { runAlternatingPair } from "../measurements";
import { printReport } from "../report";
import { upperMedian } from "../statistics";

type RoutingJob = Extract<ComputeJob, { kind: "routing" }>;
type BenchmarkJob = Omit<RoutingJob, "interaction"> & {
  interaction: { movedNodeIds: Set<string> } & (
    { previousNodes: GraphModel["nodes"] } | { nodes: GraphModel["nodes"] }
  );
};
const results = [];
for (const [nodeCount, edgeCount, movedCount] of [
  [100, 400, 1],
  [100, 400, 50],
  [1000, 5000, 1],
  [1000, 5000, 128],
  [1000, 5000, 1000],
] as const) {
  const graph: GraphModel = {
    ...createEmptyGraphModel(),
    nodes: Array.from({ length: nodeCount }, (_, order) => ({
      id: `n${order}`,
      label: order % 4 === 0 ? `Long node label ${order}` : `${order}`,
      order,
      x: (order % 32) * 96,
      y: Math.floor(order / 32) * 96,
    })),
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      id: `e${index}`,
      source: `n${index % nodeCount}`,
      target: `n${(index + 1) % nodeCount}`,
      weight: `${index % 10}`,
    })),
  };
  const movedNodeIds = new Set(
    graph.nodes.slice(0, movedCount).map((node) => node.id),
  );
  const previousMeta = previousRoutingMeta(graph);
  const fullPrepare: number[] = [],
    compactPrepare: number[] = [],
    fullClone: number[] = [],
    compactClone: number[] = [],
    fullTotal: number[] = [],
    compactTotal: number[] = [];
  const measure = (isCompact: boolean, round: number) => {
    const start = performance.now();

    const positioned = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        movedNodeIds.has(node.id)
          ? { ...node, x: node.x + round, y: node.y + round }
          : { ...node },
      ),
    };
    const previousNodes = withMeasuredNodeGeometry(graph).nodes.filter((node) =>
      movedNodeIds.has(node.id),
    );
    const job: BenchmarkJob = {
      kind: "routing",
      model: withMeasuredNodeGeometry(positioned),
      options: { mode: "quality", previousMeta },
      interaction: isCompact
        ? { previousNodes, movedNodeIds }
        : {
            nodes: [
              ...withMeasuredNodeGeometry(positioned).nodes,
              ...previousNodes,
            ],
            movedNodeIds,
          },
    };

    const snapshot = new Map(previousMeta);
    const prepared = performance.now();
    const transported = structuredClone(job);
    const cloned = performance.now();
    const restored =
      "nodes" in transported.interaction
        ? transported.interaction.nodes
        : restoreRoutingInteractionNodes(
            transported.model,
            transported.interaction,
          );
    const end = performance.now();
    if (round >= 10) {
      (isCompact ? compactPrepare : fullPrepare).push(prepared - start);
      (isCompact ? compactClone : fullClone).push(cloned - prepared);
      (isCompact ? compactTotal : fullTotal).push(end - start);
    }
    assert.equal(snapshot.size, previousMeta.size);
    return { job: transported, restored };
  };
  for (let round = 0; round < 60; round++) {
    const [full, compact] = runAlternatingPair(
      round,
      () => measure(false, round),
      () => measure(true, round),
    );
    assert.deepEqual(compact.job.model, full.job.model);
    assert.deepEqual(compact.job.options, full.job.options);
    assert.deepEqual(compact.restored, full.restored);
    assert.deepEqual(
      compact.job.interaction.movedNodeIds,
      full.job.interaction.movedNodeIds,
    );
  }
  results.push({
    nodeCount,
    edgeCount,
    movedCount,
    fullInteractionNodes: nodeCount + movedCount,
    compactInteractionNodes: movedCount,
    fullPrepareMedianMs: upperMedian(fullPrepare),
    compactPrepareMedianMs: upperMedian(compactPrepare),
    fullCloneMedianMs: upperMedian(fullClone),
    compactCloneMedianMs: upperMedian(compactClone),
    fullPrepareCloneMedianMs: upperMedian(fullTotal),
    compactPrepareCloneRestoreMedianMs: upperMedian(compactTotal),
    totalSpeedup: upperMedian(fullTotal) / upperMedian(compactTotal),
    equivalencePasses: 60,
  });
}
const report = {
  environment:
    "Bun CPU: position-model preparation, cached estimated font measurements, reply-baseline snapshot, structured clone and Worker-side obstacle restoration; no DOM, Worker scheduler or browser pointer latency",
  results,
};
printReport(report);

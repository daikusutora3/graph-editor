import assert from "node:assert/strict";
import { createCalculationCanvas } from "../../fixtures/calculation-canvas";
import {
  hitboxBenchmarkCases,
  readFullHitboxes,
} from "../../fixtures/canvas-rendering";
import { createRenderedHitboxReader } from "@/features/graph-editor/adapters/cytoscape/rendered-hitbox-reader";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { previousRoutingMeta } from "../../fixtures/routing-benchmarks";
import {
  createRoutingDelta,
  restoreRoutingDelta,
} from "@/features/graph-editor/compute/routing-result";
import type { ComputeJob } from "@/features/graph-editor/compute/worker-protocol";
import { runAlternatingPair } from "../measurements";
import { printReport } from "../report";
import { upperMedian } from "../statistics";

const results = [];
for (const { nodeCount, edgeCount, graph } of hitboxBenchmarkCases()) {
  const baseline = createCalculationCanvas(graph);
  const optimized = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(optimized.cy);
  const readFull = () => readFullHitboxes(baseline.cy, graph);
  const readPartial = () => reader.read(graph, true);
  readPartial();
  const fullTimes: number[] = [],
    partialTimes: number[] = [];
  try {
    for (let i = 0; i < 30; i++) {
      const position = { x: (i % 2) * 24, y: 24 };
      const measure = <T>(
        cy: typeof baseline.cy,
        read: () => T,
        samples: number[],
      ) => {
        const start = performance.now();
        const node = cy.getElementById("n0");
        node.position(position);
        refreshCytoscapeGeometry(cy.collection(node));
        const result = read();
        if (i >= 5) samples.push(performance.now() - start);
        return result;
      };
      const [full, partial] = runAlternatingPair(
        i,
        () => measure(baseline.cy, readFull, fullTimes),
        () => measure(optimized.cy, readPartial, partialTimes),
      );
      assert.deepEqual(
        partial,
        full,
        "incremental geometry must equal full geometry",
      );
    }
    const previous = previousRoutingMeta(graph);
    const job: ComputeJob = {
      kind: "routing",
      model: {
        ...graph,
        nodes: graph.nodes.map((node) => ({ ...node, measuredWidth: 48 })),
      },
      options: { mode: "quality", previousMeta: previous },
      interaction: {
        previousNodes: [{ ...graph.nodes[0]!, x: 24 }],
        movedNodeIds: new Set(["n0"]),
      },
    };
    const cloneTimes: number[] = [];
    for (let i = 0; i < 30; i++) {
      const start = performance.now();
      const copy: ComputeJob = structuredClone(job);
      if (i >= 5) cloneTimes.push(performance.now() - start);
      assert.equal(copy.model.nodes.length, nodeCount);
    }
    const routed = new Map(
      [...previous]
        .reverse()
        .map(([id, meta], index) => [
          id,
          index < 10
            ? { ...meta, bowPx: 48, controlPointDistancesPx: [48] }
            : meta,
        ]),
    );
    const fullResponseTimes: number[] = [],
      deltaResponseTimes: number[] = [];
    for (let i = 0; i < 30; i++) {
      const [clonedFull, restoredDelta] = runAlternatingPair(
        i,
        () => {
          const start = performance.now();
          const full = structuredClone(routed);
          if (i >= 5) fullResponseTimes.push(performance.now() - start);
          return full;
        },
        () => {
          const start = performance.now();
          const snapshot = new Map(previous);
          const delta = createRoutingDelta(routed, previous)!;
          const restored = restoreRoutingDelta(
            structuredClone(delta),
            snapshot,
          );
          if (i >= 5) deltaResponseTimes.push(performance.now() - start);
          return restored;
        },
      );
      assert.deepEqual([...restoredDelta], [...clonedFull]);
    }
    results.push({
      nodeCount,
      edgeCount,
      fullMedianMs: upperMedian(fullTimes),
      incrementalMedianMs: upperMedian(partialTimes),
      speedup: upperMedian(fullTimes) / upperMedian(partialTimes),
      workerCompactPayloadCloneMedianMs: upperMedian(cloneTimes),
      workerFullResponseMedianMs: upperMedian(fullResponseTimes),
      workerDeltaResponseMedianMs: upperMedian(deltaResponseTimes),
      workerResponseSpeedup:
        upperMedian(fullResponseTimes) / upperMedian(deltaResponseTimes),
      equivalencePasses: 30,
    });
  } finally {
    reader.dispose();
    baseline.cy.destroy();
    optimized.cy.destroy();
  }
}
const report = {
  environment:
    "Bun CPU, real Cytoscape projections with stubbed font metrics; not browser frame latency",
  results,
};
printReport(report);

import assert from "node:assert/strict";
import { mock } from "bun:test";
import { installHookHarness } from "../../fixtures/react-hook-harness.mjs";
import { gridCycleGraph } from "../../fixtures/cycle-graphs";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";

// Measure the main-thread work up to dispatch. No worker, browser paint or
// asynchronous route calculation is included.
const harness = installHookHarness();
let dispatched;
mock.module("@/features/graph-editor/compute/worker-client", () => ({
  computeRoutingInWorker: (graph) => {
    dispatched = graph;
    return new Promise(() => {});
  },
}));
mock.module(
  "@/features/graph-editor/adapters/browser/canvas-typography",
  () => ({
    observeCanvasTypography: () => () => {},
  }),
);
mock.module("@/features/graph-editor/compute/rust-kernel", () => ({
  getRustKernelReady: () => false,
  subscribeRustKernel: () => () => {},
  initializeRustKernel: async () => {},
}));
const { useEdgeRoutingMeta } =
  await import("@/features/graph-editor/canvas/use-edge-routing-meta");
const { measure, metrics } = createMeasurements(51, 10);
for (const [nodes, edges] of [
  [20, 30],
  [1000, 5000],
]) {
  const original = gridCycleGraph(nodes, edges);
  const moved = {
    ...original,
    nodes: original.nodes.map((node, i) =>
      i === 0 ? { ...node, x: node.x + 17 } : node,
    ),
  };
  const relabeled = {
    ...original,
    edges: original.edges.map((edge, i) =>
      i === 0 ? { ...edge, label: "changed" } : edge,
    ),
  };
  for (const [name, edited] of [
    ["move node", moved],
    ["edit edge", relabeled],
  ]) {
    let graph = original;
    const hook = harness(() => useEdgeRoutingMeta(graph));
    hook.render();
    measure(`${nodes}/${edges} ${name}`, () => {
      graph = graph === original ? edited : original;
      dispatched = undefined;
      const { routingReady } = hook.render();
      assert.equal(routingReady, false);
      assert.equal(dispatched.edges, graph.edges);
      return dispatched;
    });
    hook.unmount();
  }
}
const { changed, missing } = reportMetrics(metrics);
if (changed || missing)
  throw new Error("Routing inputs differ from the baseline");

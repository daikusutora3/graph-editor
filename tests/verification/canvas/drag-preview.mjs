import assert from "node:assert/strict";
import { mock } from "bun:test";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { defaultEdgeRoutingMeta } from "@/features/graph-editor/core/layout/edge-routing";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";

const requests = [];
mock.module("@/features/graph-editor/compute/worker-client", () => ({
  computeRoutingInWorker: (graph, options, signal, interaction) =>
    new Promise((resolve) => {
      requests.push({ graph, options, signal, interaction, resolve });
    }),
}));
const { createDragPreview } =
  await import("@/features/graph-editor/canvas/graph-canvas-drag-preview");

const graph = {
  ...createEmptyGraphModel(),
  nodes: [
    { id: "a", label: "A", order: 0, x: 0, y: 0 },
    { id: "b", label: "B", order: 1, x: 200, y: 0 },
  ],
  edges: [{ id: "e", source: "a", target: "b" }],
};
function route(bowPx) {
  return new Map([
    [
      "e",
      { ...defaultEdgeRoutingMeta, bowPx, controlPointDistancesPx: [bowPx] },
    ],
  ]);
}
const original = route(0);
const { cy } = createCalculationCanvas(graph, original);
const frames = new Set();
const timers = new Set();
const drain = (queue) => {
  const callbacks = [...queue];
  queue.clear();
  for (const callback of callbacks) callback();
};
globalThis.window = {
  requestAnimationFrame(callback) {
    frames.add(callback);
    return callback;
  },
  cancelAnimationFrame: (callback) => frames.delete(callback),
  setTimeout(callback) {
    timers.add(callback);
    return callback;
  },
  clearTimeout: (callback) => timers.delete(callback),
};
const applied = [];
let reads = 0;
const preview = createDragPreview({
  graph,
  edgeRoutingOptions: { mode: "quality" },
  acceptRoutingMeta(model, routes) {
    applied.push({ model, routes });
  },
  updateRenderedHitboxes() {
    reads++;
  },
});
const move = (x) => {
  cy.getElementById("a").position({ x, y: 0 });
  preview.schedule(cy);
};
const moved = new Set(["a"]);
preview.begin(original, moved);
move(10);
move(20);
assert.equal(frames.size, 1, "pointer movements share a frame");
drain(frames);
drain(timers);
assert.equal(requests.length, 1);
assert.equal(requests[0].graph.nodes[0].x, 20);
assert.deepEqual(requests[0].interaction.movedNodeIds, moved);
assert.equal(requests[0].interaction.previousNodes[0].x, 0);
move(30);
drain(frames);
assert.equal(requests.length, 1, "at most one worker request in flight");

const stale = route(10);
requests[0].resolve(stale);
await Promise.resolve();
assert.equal(applied.length, 0, "a stale position must not be applied");
assert.equal(timers.size, 1);
drain(timers);
assert.equal(requests[1].options.previousMeta, stale);
assert.equal(requests[1].graph.nodes[0].x, 30);

move(40);
preview.flush(cy);
assert.equal(
  requests[1].signal.aborted,
  true,
  "release cancels an earlier preview",
);
const latest = route(40);
requests[2].resolve(latest);
await Promise.resolve();
requests[1].resolve(route(30));
await Promise.resolve();
assert.equal(applied.length, 1);
assert.equal(applied[0].model.nodes[0].x, 40);
assert.equal(applied[0].routes, latest);
drain(frames);
assert.ok(reads > 0);

preview.flush(cy);
preview.restore(cy, original);
assert.equal(requests[3].signal.aborted, true);
requests[3].resolve(route(60));
await Promise.resolve();
assert.deepEqual(applied.at(-1), { model: graph, routes: original });
assert.equal(applied.length, 2);
assert.equal(frames.size, 0);
assert.equal(timers.size, 0);

preview.begin(original, moved);
preview.flush(cy);
requests[4].resolve(null);
await Promise.resolve();
for (let turn = 0; frames.size && turn < 30; turn++) drain(frames);
assert.equal(
  applied.length,
  3,
  "unavailable worker uses the local routing task",
);
assert.ok(applied[2].routes.has("e"));
move(70);
preview.cancel();
assert.equal(frames.size, 0);
assert.equal(timers.size, 0);
const previousReads = reads;
const requestCount = requests.length;
const isolated = createDragPreview({
  graph: { ...graph, edges: [] },
  edgeRoutingOptions: { mode: "quality" },
  acceptRoutingMeta: () => assert.fail("No routes to update"),
  updateRenderedHitboxes: () => reads++,
});
isolated.begin(new Map(), moved);
isolated.flush(cy);
drain(frames);
assert.equal(
  reads,
  previousReads + 1,
  "An isolated drag still updates hitboxes",
);
assert.equal(requests.length, requestCount, "An isolated drag skips routing");
isolated.cancel();
cy.destroy();
console.log(
  "Drag preview coalescing, stale results, release, rollback and fallback passed",
);

import assert from "node:assert/strict";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import { createCallbackQueue } from "@/tests/fixtures/callback-queue.mjs";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";

const harness = installHookHarness();
const { useGraphInlineEdit } =
  await import("@/features/graph-editor/canvas/graph-canvas-inline-edit-state");
const { useCanvasEdgeBending } =
  await import("@/features/graph-editor/canvas/graph-canvas-edge-bending");
const graph = {
  ...createEmptyGraphModel({ weighted: true }),
  nodes: [
    { id: "a", label: "A", order: 0, x: 20, y: 30 },
    { id: "b", label: "B", order: 1, x: 70, y: 30 },
  ],
  edges: [{ id: "e", source: "a", target: "b", weight: "3" }],
};

const node = { nodeIds: ["a"], edgeIds: [] };
const edge = { nodeIds: [], edgeIds: ["e"] };
for (const [selection, kind] of [
  [node, "node-label"],
  [edge, "edge-weight"],
]) {
  const synced = [];
  const options = {
    contextMenuTarget: null,
    cyRef: { current: null },
    edgeLabelHitboxes: [{ id: "e", x: 45, y: 30 }],
    graph,
    mode: "select",
    nodeHitboxes: graph.nodes,
    selectionRef: { current: selection },
    setContextMenuTarget() {},
    syncContextSelection: (target) => synced.push(target),
    zoomPercent: 100,
  };
  const hook = harness(() => useGraphInlineEdit(options));
  hook.render();
  const edit = hook.value.editSelection;
  options.selectionRef.current = { nodeIds: ["a"], edgeIds: ["e"] };
  assert.equal(edit(), false, "the current mixed selection cannot be renamed");
  options.selectionRef.current = selection;
  options.mode = "edge";
  assert.equal(hook.render().editSelection(), false);
  options.mode = "select";
  options.contextMenuTarget = { kind: "node", nodeId: "a" };
  assert.equal(hook.render().editSelection(), false);
  options.contextMenuTarget = null;
  assert.equal(hook.render().editSelection(), true);
  hook.render();
  assert.equal(hook.value.edit.kind, kind);
  assert.equal(hook.value.edit.value, selection === node ? "A" : "3");
  assert.equal(
    hook.value.editSelection(),
    false,
    "an active draft must not be replaced",
  );
  assert.equal(synced.length, 1);
  hook.unmount();
}

{
  const original = {
    bowPx: 4,
    controlPointDistancesPx: [3, 5],
    controlPointWeights: [0.25, 0.75],
  };
  const changes = [];
  const item = {
    empty: () => false,
    isEdge: () => true,
    renderedMidpoint: () => ({ x: 45, y: 45 }),
    data: (next) => changes.push(next),
  };
  const options = {
    cyRef: { current: { getElementById: () => item, zoom: () => 1.5 } },
    edges: graph.edges,
    edgeRoutingMeta: new Map([["e", original]]),
    executeCommand: () => ({ status: "rejected" }),
  };
  const hook = harness(() => useCanvasEdgeBending(options));
  const bend = { bowPx: 30, bowT: 0.4 };
  const actions = hook.render();
  assert.deepEqual(actions.previewEdgeBow("e", bend), { x: 45, y: 45 });
  actions.commitEdgeBend("e", bend);
  assert.deepEqual(
    changes,
    [
      { bow: 30, controlPointDistances: [30], controlPointWeights: [0.4] },
      {
        bow: 4,
        controlPointDistances: [3, 5],
        controlPointWeights: [0.25, 0.75],
      },
    ],
    "a rejected edit restores both original control points",
  );
  options.cyRef.current = null;
  assert.equal(actions.previewEdgeBow("e", bend), null);
  assert.equal(actions.getZoom(), 1);
  hook.unmount();
}

{
  const { useRangeSelectionPreview } =
    await import("@/features/graph-editor/canvas/graph-canvas-range-selection-preview");
  using canvas = createCalculationCanvas(graph);
  const { cy } = canvas;
  const frames = createCallbackQueue();
  globalThis.window = Object.assign(new EventTarget(), {
    requestAnimationFrame: frames.schedule,
    cancelAnimationFrame: frames.cancel,
  });
  const options = {
    containerRef: {
      current: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    },
    cyRef: { current: cy },
    enabled: true,
    rangeSelectionFilterRef: { current: "all" },
  };
  const hook = harness(() => useRangeSelectionPreview(options));
  const start = hook.render();
  const down = {
    button: 0,
    pointerId: 1,
    shiftKey: true,
    nativeEvent: { clientX: -100, clientY: -100 },
  };
  const dispatch = (type, x = 200) =>
    window.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId: down.pointerId,
        clientX: x,
        clientY: x,
      }),
    );
  function previewTo(x) {
    dispatch("pointermove", x);
    hook.flushFrames(frames.pending);
    return cy
      .elements(".range-preview")
      .map((item) => item.id())
      .toSorted();
  }
  assert.equal(start(down), true);
  assert.deepEqual(previewTo(200), ["a", "b", "e"]);
  assert.deepEqual(previewTo(-50), []);
  assert.deepEqual(previewTo(200), ["a", "b", "e"]);
  dispatch("pointermove", -50);
  dispatch("pointercancel");
  assert.equal(frames.pending.size, 0);
  assert.equal(cy.elements(".range-preview").length, 0);

  options.rangeSelectionFilterRef.current = "edges";
  assert.equal(start(down), true);
  assert.deepEqual(previewTo(200), ["e"]);
  hook.unmount();
  assert.equal(cy.elements(".range-preview").length, 0);
}
console.log("Canvas selection, label editing and rejected edge bends passed");

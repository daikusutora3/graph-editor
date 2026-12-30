import assert from "node:assert/strict";
import { createCallbackQueue } from "@/tests/fixtures/callback-queue.mjs";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";
import cytoscape from "cytoscape";

const harness = installHookHarness();
const timers = createCallbackQueue();
Object.assign(globalThis, {
  window: {
    setTimeout: timers.schedule,
    clearTimeout: timers.cancel,
  },
  document: {
    createElement: () => ({
      getContext: () => ({
        measureText: (text) => ({ width: text.length * 7 }),
      }),
    }),
  },
});

const { SelectEdgeHitboxes } =
  await import("@/features/graph-editor/canvas/GraphCanvasEdgeHitboxes.tsx");

{
  const cy = cytoscape({ headless: true });
  let zoomReads = 0;
  const previews = [];
  const commits = [];
  const cancels = [];
  const listeners = new Map();
  window.addEventListener = (type, callback) => listeners.set(type, callback);
  window.removeEventListener = (type) => listeners.delete(type);
  const edge = { id: "e", sourceX: 0, sourceY: 0, targetX: 44.9, targetY: 0 };
  const other = { ...edge, id: "other", x: 34, y: 80 };
  const selections = [],
    edits = [],
    menus = [];
  let edges = [edge, other];
  const hook = harness(() =>
    SelectEdgeHitboxes({
      edges,
      selectedEdgeIds: new Set(),
      rangeSelectionActive: false,
      weighted: false,
      getZoom: () => {
        zoomReads++;
        return cy.zoom();
      },
      onSelect: (id, additive) => selections.push([id, additive]),
      onContextMenu: (item) => menus.push(item),
      onEdit: (id, position) => edits.push([id, position]),
      onRangeSelectionPointerDown: () => false,
      onBendPreview: (_id, bend) => previews.push(bend),
      onBendCommit: (_id, bend) => commits.push(bend),
      onBendCancel: (id) => cancels.push(id),
    }),
  );
  const handlers = hook.render().props;
  assert.equal(
    zoomReads,
    0,
    "zoom is read at the gesture boundary rather than during render",
  );
  cy.zoom(0.0449);
  const captured = new Set();
  globalThis.Element = class {
    constructor(index) {
      this.index = index;
    }
    getAttribute(name) {
      return name === "data-hit-index" ? this.index : null;
    }
    setPointerCapture(id) {
      captured.add(id);
    }
    releasePointerCapture(id) {
      captured.delete(id);
    }
  };
  const event = {
    button: 0,
    pointerId: 1,
    target: new Element("0"),
    currentTarget: { getBoundingClientRect: () => ({ left: 10, top: 20 }) },
    clientX: 28,
    clientY: 20,
    stopPropagation() {},
    preventDefault() {},
  };
  const moved = { clientX: 32.45, clientY: 22.245 };
  handlers.onPointerDown(event);
  assert(captured.has(1));
  handlers.onPointerMove({ ...event, ...moved, target: new Element("1") });
  handlers.onPointerUp(event);
  assert.equal(captured.size, 0);
  assert.equal(zoomReads, 1);
  assert.deepEqual(previews, [{ bowPx: 100, bowT: 0.5 }]);
  assert.deepEqual(
    commits,
    previews,
    "fractional zoom bend is committed without rounding error",
  );

  handlers.onClick(event);
  assert.deepEqual(
    selections,
    [["e", false]],
    "a bend belongs to the captured edge and suppresses its next click",
  );
  const second = {
    ...event,
    target: new Element("1"),
    detail: 0,
    shiftKey: true,
  };
  handlers.onClick(second);
  handlers.onDoubleClick(second);
  handlers.onContextMenu(second);
  assert.deepEqual(selections.at(-1), ["other", true]);
  assert.deepEqual(edits, [["other", { x: 34, y: 80 }]]);
  assert.deepEqual(menus, [other]);
  const finger = { ...event, isPrimary: true, pointerType: "touch" };
  const secondFinger = { ...finger, isPrimary: false, pointerId: 2 };
  handlers.onPointerDown(finger);
  handlers.onPointerMove({ ...finger, ...moved });
  listeners.get("pointerdown")(finger);
  assert.deepEqual(cancels, [], "the bending finger does not stop itself");
  listeners.get("pointerdown")(secondFinger);
  assert.deepEqual(cancels, ["e"], "a second finger undoes the bend to zoom");
  handlers.onPointerDown(secondFinger);
  for (const pointer of [finger, secondFinger]) {
    handlers.onPointerMove({ ...pointer, clientX: 40, clientY: 30 });
    handlers.onPointerUp(pointer);
  }
  assert.equal(previews.length, 2, "neither finger bends the edge from there");
  assert.equal(commits.length, 1);
  assert.equal(captured.size, 0);
  edges = [other];
  const next = hook.render().props;
  const count = selections.length;
  next.onClick(second);
  next.onClick({ ...event, target: new Element(null) });
  assert.equal(
    selections.length,
    count,
    "ignore a removed target and the non-interactive SVG",
  );
  next.onClick({ ...event, detail: 0, shiftKey: false });
  assert.deepEqual(
    selections.at(-1),
    ["other", false],
    "use the latest order for keyboard activation",
  );
  next.onPointerDown(event);
  next.onPointerMove({ ...event, ...moved });
  hook.unmount();
  assert.deepEqual(cancels, ["e", "other"]);
  assert.equal(captured.size, 0);
  assert.equal(listeners.size, 0);
  cy.destroy();
}

const { syncCytoscapeElements } =
  await import("@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync.ts");
const { graphModelToCytoscapeElements } =
  await import("@/features/graph-editor/adapters/cytoscape/cytoscape-adapter.ts");
const { getCytoscapeElement } =
  await import("@/features/graph-editor/adapters/cytoscape/cytoscape-ids.ts");
const { createEmptyGraphModel } =
  await import("@/features/graph-editor/core/graph/graph-factory.ts");

{
  const { useHtmlNodeDrag } =
    await import("@/features/graph-editor/canvas/graph-canvas-html-node-drag.ts");
  const { useCytoscapeInteractionEvents } =
    await import("@/features/graph-editor/canvas/graph-canvas-interaction-events.ts");
  const { toGraphPosition, toCytoscapePosition } =
    await import("@/features/graph-editor/adapters/cytoscape/cytoscape-coordinates.ts");
  const { graphAtom, syncExternalGraphAtom } =
    await import("@/features/graph-editor/shell/state/graph-atoms.ts");
  const { cancelScheduledStoredGraphWrite, uninstallStorageFlushListeners } =
    await import("@/features/graph-editor/adapters/browser/stored-graph.ts");
  const { executeCommandAtom, undoAtom, redoAtom } =
    await import("@/features/graph-editor/shell/state/history-atoms.ts");
  const { createStore } = await import("jotai/vanilla");
  const frameQueue = createCallbackQueue();
  const listeners = new Map();
  const dragListeners = () =>
    [...listeners.keys()].filter((type) => /^(pointer|blur)/.test(type));
  globalThis.getComputedStyle = () => ({
    getPropertyValue: () => "",
    fontSize: "16px",
  });
  Object.assign(window, {
    requestAnimationFrame: frameQueue.schedule,
    cancelAnimationFrame: frameQueue.cancel,
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type, callback) => {
      if (listeners.get(type) === callback) listeners.delete(type);
    },
  });
  document.addEventListener = () => {};
  document.removeEventListener = () => {};
  for (const snapToGrid of [false, true]) {
    const store = createStore();
    const graph = {
      ...createEmptyGraphModel({ autoEdgeRouting: false, snapToGrid }),
      nodes: [
        { id: "__proto__", label: "A", order: 0, x: 999999720, y: 999999720 },
        { id: "constructor", label: "B", order: 1, x: 999999840, y: 999999840 },
      ],
    };
    store.set(syncExternalGraphAtom, graph);
    const cy = cytoscape({
      headless: true,
      layout: { name: "preset", fit: false },
    });
    cy.zoom(1.5);
    const sync = () =>
      syncCytoscapeElements(
        cy,
        graphModelToCytoscapeElements(store.get(graphAtom)),
      );
    sync();
    const selectionRef = {
      current: { nodeIds: graph.nodes.map((node) => node.id), edgeIds: [] },
    };
    const hook = harness(() =>
      useHtmlNodeDrag({
        cyRef: { current: cy },
        draggingNodeIdsRef: { current: new Set() },
        edgeRoutingMeta: new Map(),
        edgeRoutingOptions: { mode: "simple" },
        executeCommand: (command) => store.set(executeCommandAtom, command),
        acceptRoutingMeta() {},
        graph,
        selectionRef,
        setSelection: (selection) => {
          selectionRef.current = selection;
        },
        updateRenderedHitboxes() {},
      }),
    );
    hook.render();
    const capturedPointers = new Set();
    const event = {
      type: "pointerdown",
      button: 0,
      pointerId: 9,
      clientX: 10,
      clientY: 20,
      currentTarget: {
        setPointerCapture: (pointerId) => capturedPointers.add(pointerId),
        releasePointerCapture: (pointerId) =>
          capturedPointers.delete(pointerId),
        hasPointerCapture: (pointerId) => capturedPointers.has(pointerId),
      },
      preventDefault() {},
    };
    hook.value.start(event, "__proto__");
    hook.value.update({ ...event, clientX: 46, clientY: 44 });
    hook.value.cancel();
    graph.nodes.forEach((node) =>
      assert.deepEqual(
        toGraphPosition(cy, getCytoscapeElement(cy, node.id).position()),
        { x: node.x, y: node.y },
        "cancel restores domain snapshot",
      ),
    );
    hook.value.start(event, "__proto__");
    hook.value.update({ ...event, clientX: 46, clientY: 44 });
    hook.value.finish({
      ...event,
      type: "pointerup",
      clientX: 46,
      clientY: 44,
    });
    const moved = store.get(graphAtom);
    for (const [index, node] of moved.nodes.entries()) {
      const original = graph.nodes[index];
      const x = original.x + 24,
        y = original.y + 16;
      assert.deepEqual(
        { x: node.x, y: node.y },
        snapToGrid
          ? { x: Math.round(x / 24) * 24, y: Math.round(y / 24) * 24 }
          : { x, y },
      );
    }
    store.set(undoAtom);
    sync();
    assert.deepEqual(
      store.get(graphAtom),
      graph,
      "Undo preserves original domain coordinates",
    );
    store.set(redoAtom);
    sync();
    assert.deepEqual(
      store.get(graphAtom),
      moved,
      "Redo preserves moved domain coordinates",
    );
    for (const moves of [[], [{ clientX: 846, clientY: 444 }]]) {
      store.set(syncExternalGraphAtom, graph);
      sync();
      hook.value.start(event, "__proto__");
      for (const position of moves)
        hook.value.update({ ...event, ...position });
      const release = { ...event, type: "pointerup", clientX: 46, clientY: 44 };
      const other = { ...release, pointerId: 10 };
      hook.value.update({
        ...other,
        type: "pointermove",
        preventDefault: () =>
          assert.fail("An unrelated pointer must pass through"),
      });
      hook.value.finish(other);
      listeners.get("pointerup")(other);
      assert.deepEqual(
        store.get(graphAtom),
        graph,
        "A different pointer cannot commit the active drag",
      );
      assert(capturedPointers.has(event.pointerId));
      listeners.get("pointerup")(release);
      // The same release also reaches React after the window capture listener.
      hook.value.finish(release);
      assert.deepEqual(
        store.get(graphAtom),
        moved,
        "Window pointerup commits its final coordinates even without a move event or after a superseded preview",
      );
      assert.equal(capturedPointers.size, 0);
      assert.deepEqual(
        dragListeners(),
        [],
        "the drag listeners are removed after release",
      );
      store.set(undoAtom);
      sync();
      assert.deepEqual(store.get(graphAtom), graph);
      store.set(redoAtom);
      sync();
      assert.deepEqual(store.get(graphAtom), moved);
    }
    const selected = { nodeIds: [], edgeIds: ["selected-before"] };
    for (const end of [
      "blur",
      "pointercancel",
      "react-pointercancel",
      "tap",
      "pinch",
    ]) {
      store.set(syncExternalGraphAtom, graph);
      sync();
      selectionRef.current = selected;
      hook.value.start(event, "__proto__");
      if (end !== "tap")
        hook.value.update({ ...event, clientX: 846, clientY: 444 });
      if (end === "react-pointercancel")
        hook.value.finish({
          ...event,
          type: "pointercancel",
          clientX: 46,
          clientY: 44,
        });
      else if (end === "tap")
        listeners.get("pointerup")({
          ...event,
          type: "pointerup",
          clientX: 11,
          clientY: 21,
        });
      else if (end === "pinch") {
        const secondFinger = {
          ...event,
          isPrimary: false,
          pointerId: 10,
          pointerType: "touch",
        };
        listeners.get("pointerdown")(event);
        assert.equal(
          dragListeners().length,
          4,
          "its own press does not end the drag",
        );
        listeners.get("pointerdown")(secondFinger);
        assert.equal(
          selectionRef.current,
          selected,
          "a pinch that starts on a vertex leaves the selection alone",
        );
        hook.value.start(secondFinger, "constructor");
        assert.equal(
          selectionRef.current,
          selected,
          "the second finger drags no vertex either",
        );
      } else listeners.get(end)({ ...event, type: end });
      assert.deepEqual(
        store.get(graphAtom),
        graph,
        `${end} preserves the graph`,
      );
      for (const node of graph.nodes)
        assert.deepEqual(
          toGraphPosition(cy, getCytoscapeElement(cy, node.id).position()),
          { x: node.x, y: node.y },
          `${end} restores the domain snapshot without committing terminal coordinates`,
        );
      assert.equal(capturedPointers.size, 0);
      assert.deepEqual(
        dragListeners(),
        [],
        `the drag listeners are removed after ${end}`,
      );
    }
    hook.unmount();
    cancelScheduledStoredGraphWrite();
    uninstallStorageFlushListeners();
    assert.equal(frameQueue.pending.size, 0);
    assert.equal(listeners.size, 0);

    const taps = [];
    const interactions = harness(() =>
      useCytoscapeInteractionEvents({
        cyRef: { current: cy },
        mode: "node",
        onPlaceNode: (position) => taps.push(position),
        rangeSelectionFilterRef: { current: "all" },
        setContextMenuTarget() {},
        setEdgeDraft() {},
        setSelection() {},
      }),
    );
    interactions.render();
    const placed = { x: 999999900, y: 999999880 };
    cy.emit({ type: "tap", position: toCytoscapePosition(cy, placed) });
    assert.deepEqual(taps, [placed], "background taps become domain positions");
    interactions.unmount();
    cy.destroy();
    cancelScheduledStoredGraphWrite();
  }
}

const { createCalculationCanvas } =
  await import("@/tests/fixtures/calculation-canvas");
const { singleNodeGraph } = await import("@/tests/fixtures/editor-graph");

{
  const { useRenderedHitboxes } =
    await import("@/features/graph-editor/canvas/graph-canvas-rendered-hitboxes.ts");
  const graph = {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "a", label: "A", order: 0, x: 999880, y: 0 },
      { id: "b", label: "B", order: 1, x: 1000000, y: 0 },
    ],
  };
  using calculation = createCalculationCanvas(graph);
  const { cy } = calculation;
  cy.zoom(1.5);
  cy.pan({ x: -1499550, y: 400 });
  const draggingNodeIdsRef = { current: new Set() };
  const hook = harness(() =>
    useRenderedHitboxes({
      draggingNodeIdsRef,
      graph,
      mode: "select",
      layout: "desktop",
    }),
  );
  hook.render();
  hook.value.hitboxLayerRef.current = { style: { transform: "" } };

  const vertex = getCytoscapeElement(cy, "b");
  const readGaps = async () => {
    hook.value.flushRenderedHitboxes(cy);
    await hook.flush();
    return hook.value.nodeHitboxes.map(({ gap }) => gap !== undefined);
  };
  assert.deepEqual(await readGaps(), [false, false]);
  const start = { ...vertex.position() };
  draggingNodeIdsRef.current = new Set(["b"]);
  vertex.position({ x: start.x - 60, y: start.y });
  assert.deepEqual(
    await readGaps(),
    [false, false],
    "press areas keep their size while a vertex is dragged",
  );
  draggingNodeIdsRef.current = new Set();
  assert.deepEqual(
    await readGaps(),
    [true, true],
    "press areas of close vertices shrink when the drag ends",
  );
  vertex.position(start);
  assert.deepEqual(await readGaps(), [false, false]);
  cy.on("pan", () => hook.value.panRenderedHitboxes(cy));
  const moved = {
    ...graph,
    nodes: graph.nodes.map((node) => ({ ...node, x: node.x + 1 })),
  };
  cy.batch(() =>
    syncCytoscapeElements(
      cy,
      graphModelToCytoscapeElements(moved, { edgeRoutingMeta: new Map() }),
    ),
  );
  assert.equal(
    hook.value.hitboxLayerRef.current.style.transform,
    "",
    "origin compensation does not transiently translate the overlay",
  );
  cy.panBy({ x: 15, y: -10 });
  assert.equal(
    hook.value.hitboxLayerRef.current.style.transform,
    "translate(15px, -10px)",
    "ordinary camera pan still translates the overlay",
  );
  hook.value.flushRenderedHitboxes(cy);
  await hook.flush();
  const basePan = { ...cy.pan() };
  cy.zoom({ level: 1, renderedPosition: { x: 300, y: 400 } });
  const dx = cy.pan().x - basePan.x,
    dy = cy.pan().y - basePan.y;
  assert.equal(
    hook.value.hitboxLayerRef.current.style.transform,
    dx === 0 && dy === 0 ? "" : `translate(${dx}px, ${dy}px)`,
    "zoom at a stable distant origin retains the renderer-local pan delta",
  );
  hook.unmount();
}

{
  // Hitboxes are read once, then their layer follows the view while panning.
  const { useGraphCanvasContextActions } =
    await import("@/features/graph-editor/canvas/graph-canvas-context-actions.ts");
  const { useGraphCanvasSelectionActions } =
    await import("@/features/graph-editor/canvas/graph-canvas-selection-actions.ts");
  const { useGraphCanvasModeEffects } =
    await import("@/features/graph-editor/canvas/graph-canvas-mode-effects.ts");
  const at = (left, top) => ({ getBoundingClientRect: () => ({ left, top }) });
  const canvas = at(100, 50);
  const moved = { x: 15, y: -140 };
  const hitboxLayerRef = {
    current: { ...at(100 + moved.x, 50 + moved.y), parentElement: canvas },
  };
  const targets = [];
  const setContextMenuTarget = (target) => targets.push(target);

  const actions = harness(() =>
    useGraphCanvasContextActions({
      cancelInlineEdit() {},
      executeCommand() {},
      hitboxLayerRef,
      setContextMenuTarget,
      syncContextSelection() {},
    }),
  );
  actions.render();
  const node = { id: "a", label: "A", x: 200, y: 300, width: 48, height: 48 };
  actions.value.openNodeContextMenu(node);
  actions.value.openEdgeContextMenu({
    id: "e",
    label: "7",
    x: 400,
    y: 300,
    labelWidth: 44,
    labelHeight: 32,
  });
  assert.deepEqual(
    targets.map(({ anchorRect }) => ({
      x: anchorRect.left + anchorRect.width / 2,
      y: anchorRect.top + anchorRect.height / 2,
    })),
    [
      { x: 200 + moved.x, y: 300 + moved.y },
      { x: 400 + moved.x, y: 300 + moved.y },
    ],
    "the menu opens at the item, not where it was before panning",
  );
  assert.deepEqual(
    targets.map(({ x, y }) => ({ x, y })),
    [
      { x: 200, y: 300 },
      { x: 400, y: 300 },
    ],
    "the label field stays in the coordinates of its layer",
  );
  actions.unmount();

  const selectionRef = { current: { nodeIds: [], edgeIds: [] } };
  const pointer = harness(() =>
    useGraphCanvasSelectionActions({
      hitboxLayerRef,
      selectionRef,
      setSelection(value) {
        selectionRef.current =
          typeof value === "function" ? value(selectionRef.current) : value;
      },
    }),
  );
  pointer.render();
  const nodeTarget = { kind: "node", nodeId: "a" };
  const edgeTarget = { kind: "edge", edgeId: "ab" };
  pointer.value.selectTarget(nodeTarget, false);
  pointer.value.selectTarget(edgeTarget, true);
  const mixed = selectionRef.current;
  assert.deepEqual(mixed, { nodeIds: ["a"], edgeIds: ["ab"] });
  pointer.value.syncContextSelection(edgeTarget);
  assert.equal(
    selectionRef.current,
    mixed,
    "opening a selected edge keeps the mixed selection",
  );
  pointer.value.selectTarget(nodeTarget, true);
  assert.deepEqual(selectionRef.current, { nodeIds: [], edgeIds: ["ab"] });
  pointer.value.syncContextSelection(nodeTarget);
  assert.deepEqual(selectionRef.current, { nodeIds: ["a"], edgeIds: [] });
  assert.deepEqual(
    pointer.value.hitboxPointFromPointer({
      clientX: 100 + moved.x + node.x,
      clientY: 50 + moved.y + node.y,
    }),
    { x: node.x, y: node.y },
    "an edge being drawn ends at the pointer after panning",
  );
  pointer.unmount();

  const { useEdgePointer } =
    await import("@/features/graph-editor/canvas/graph-canvas-edge-pointer.ts");
  const { getGraphCanvasViewState } =
    await import("@/features/graph-editor/canvas/graph-canvas-view-state.ts");
  globalThis.Element = Function;
  let layerX = moved.x;
  let hitboxes = [node];
  let active = true;
  const hitboxPointFromPointer = ({ clientX, clientY }) => ({
    x: clientX - layerX,
    y: clientY,
  });
  const drawing = harness(() =>
    useEdgePointer({ active, hitboxPointFromPointer, nodeHitboxes: hitboxes }),
  );
  drawing.render();
  drawing.value.moveOnCanvas({ target: null, clientX: 500, clientY: 80 });
  await drawing.flush();
  assert.deepEqual(drawing.value.cursor, { x: 500 - moved.x, y: 80 });
  layerX += 60;
  drawing.value.layerMoved();
  await drawing.flush();
  assert.deepEqual(
    drawing.value.cursor,
    { x: 440 - moved.x, y: 80 },
    "the draft line ends at the pointer that has just moved the view",
  );
  layerX = 0;
  hitboxes = [{ ...node }];
  drawing.render();
  await drawing.flush();
  assert.deepEqual(
    drawing.value.cursor,
    { x: 500, y: 80 },
    "the draft line stays at a resting pointer when zooming resets the layer",
  );
  const target = { ...node, id: "b", x: 900 };
  const draftEnd = (nodeHitboxes) =>
    getGraphCanvasViewState({
      edgeCursor: drawing.value.cursor,
      edgeDraft: "a",
      edgeHoverNodeId: drawing.value.hoverNodeId,
      editFeedback: null,
      graph: createEmptyGraphModel(),
      inlineEditActive: false,
      nodeHitboxes,
      selection: { nodeIds: [], edgeIds: [] },
    }).draftSegment.target.x;
  drawing.value.enterNode("b");
  await drawing.flush();
  assert.equal(
    draftEnd([node, target]) - draftEnd([node, { ...target, x: 700 }]),
    200,
    "zooming on the target takes the end of the draft line with it",
  );
  drawing.value.leaveNode("b", { clientX: 640, clientY: 90 });
  await drawing.flush();
  assert.equal(drawing.value.hoverNodeId, null);
  assert.deepEqual(drawing.value.cursor, { x: 640, y: 90 });
  active = false;
  drawing.render();
  await drawing.flush();
  assert.equal(drawing.value.cursor, null, "other modes draw no line");
  drawing.unmount();

  const graph = singleNodeGraph();
  using calculation = createCalculationCanvas(graph);
  const { cy } = calculation;
  const effects = harness(() =>
    useGraphCanvasModeEffects({
      contextMenuTarget: targets[0],
      cyRef: { current: cy },
      edgeDraft: null,
      graph,
      mode: "select",
      setContextMenuTarget,
      setEdgeDraft() {},
      setInlineEdit() {},
      setSelection() {},
    }),
  );
  effects.render();
  targets.length = 0;
  cy.panBy({ x: 5, y: 0 });
  assert.deepEqual(targets, [null], "moving the view closes the menu");
  effects.unmount();
  cy.panBy({ x: 5, y: 0 });
  assert.equal(targets.length, 1);
}
assert.equal(timers.pending.size, 0);
console.log("Canvas lifecycle verification passed");

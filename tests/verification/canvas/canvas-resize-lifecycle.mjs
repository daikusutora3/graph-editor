import assert from "node:assert/strict";
import { mock } from "bun:test";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";
import { installResizeEnvironment } from "@/tests/fixtures/canvas-resize.mjs";

const {
  createCanvasFixture,
  canvasWindow,
  elements,
  graph,
  frames,
  mediaQueries,
  resizeObservers,
  mutationObservers,
  listeners,
  timeouts,
  typographyProbes,
  setRootFontSize,
} = installResizeEnvironment();
const main = createCanvasFixture();
const strictFirst = createCanvasFixture();
const strictSecond = createCanvasFixture();
const besidePanel = createCanvasFixture();

const harness = installHookHarness();
let creations = 0;
const cores = [main, strictFirst, strictSecond, besidePanel];
mock.module("cytoscape", () => ({
  default: () => {
    creations++;
    return cores.shift().cy;
  },
}));
const { useGraphCanvasLifecycle } =
  await import("@/features/graph-editor/adapters/cytoscape/graph-canvas-lifecycle");
const { useRefitAfterPanel } =
  await import("@/features/graph-editor/canvas/graph-canvas-panel-fit");

function lifecycleFixture(canvas) {
  const viewportSignatures = [];
  const exportScaleSignatures = [];
  const completedFits = [];
  let hitboxRefreshes = 0;
  const options = {
    routingReady: true,
    containerRef: { current: canvas.container },
    cyRef: { current: null },
    elements,
    layout: "desktop",
    graph,
    mode: "select",
    selection: { nodeIds: ["a"], edgeIds: ["ab"] },
    selectionRef: { current: { nodeIds: ["a"], edgeIds: ["ab"] } },
    draggingNodeIdsRef: { current: new Set() },
    fitRequest: null,
    completeFit: (id) => completedFits.push(id),
    panelFitRef: { current: null },
    flushRenderedHitboxes: () => hitboxRefreshes++,
    updateRenderedHitboxes: () => hitboxRefreshes++,
    panRenderedHitboxes: () => {},
    setZoomPercent: () => {},
    notifyViewportSignature: (signature) => viewportSignatures.push(signature),
    notifyExportScaleSignature: (signature) =>
      exportScaleSignatures.push(signature),
    suppressSelectionSyncRef: { current: false },
  };
  const hook = harness(() => useGraphCanvasLifecycle(options));
  hook.render();

  canvas.renderer.render();
  hook.flushFrames(frames);
  assert.equal(hook.value.displayReady, true);
  assert.equal(hook.value.renderReady, true);
  return {
    hook,
    options,
    viewportSignatures,
    exportScaleSignatures,
    completedFits,
    get hitboxRefreshes() {
      return hitboxRefreshes;
    },
  };
}

{
  const test = lifecycleFixture(main);
  main.cy.zoom(0.73);
  main.cy.pan({ x: 17, y: -29 });
  const before = {
    elements: main.cy.elements().map((element) => ({
      id: element.id(),
      data: { ...element.data() },
      position: { ...element.position() },
    })),
    zoom: main.cy.zoom(),
    pan: { ...main.cy.pan() },
    selection: main.cy.$(":selected").map((element) => element.id()),
  };
  const observer = resizeObservers.find((entry) => !entry.disconnected);
  const densityPaints = main.paints;
  const densityHitboxes = test.hitboxRefreshes;

  for (const density of [2, 1, 3, 1]) {
    canvasWindow.devicePixelRatio = density;
    const previousQuery = mediaQueries.at(-1);
    previousQuery.notify();
    assert.equal(
      previousQuery.callbacks.size,
      0,
      "previous density listener is replaced",
    );
    assert.equal(main.renderer.canvasWidth, main.size.width * density);
    assert.equal(main.renderer.canvasHeight, main.size.height * density);
    assert.equal(
      main.painted,
      true,
      "DPR-only changes repaint before the media event returns",
    );
    assert.equal(
      main.cy.zoom(),
      before.zoom,
      "DPR-only changes preserve user zoom",
    );
    assert.deepEqual(
      main.cy.pan(),
      before.pan,
      "DPR-only changes preserve user pan",
    );
    assert.equal(test.hook.value.displayReady, true);
    assert.equal(test.hook.value.renderReady, true);
    assert.equal(test.options.cyRef.current, main.cy);
    assert.equal(JSON.parse(test.exportScaleSignatures.at(-1))[1], density);
    assert.equal(mediaQueries.at(-1).text, `(resolution: ${density}dppx)`);
    assert.equal(
      mediaQueries.filter((query) => query.callbacks.size).length,
      1,
      "exactly one current density listener remains active",
    );
  }
  assert.equal(
    main.paints - densityPaints,
    4,
    "one paint per changed DPR without any ResizeObserver delivery",
  );
  assert.ok(
    test.hitboxRefreshes - densityHitboxes >= 4,
    "DPR events retain pointer overlay refreshes",
  );
  const sameDensityPaints = main.paints;
  mediaQueries.at(-1).notify();
  assert.equal(
    main.paints,
    sameDensityPaints,
    "duplicate same-DPR events do not clear or repaint pixels",
  );
  const initialPaints = main.paints;
  const fontHitboxes = test.hitboxRefreshes;
  setRootFontSize(24);
  mutationObservers
    .filter(
      (entry) =>
        !entry.disconnected && entry.options.attributeFilter.includes("style"),
    )
    .forEach((entry) => entry.callback());
  assert.equal(
    main.cy.getElementById("a").height(),
    72,
    "runtime root style enlargement refreshes native Cytoscape node height",
  );
  assert.equal(
    main.cy.getElementById("a").width(),
    72,
    "native short-label pill width follows the fresh font palette",
  );
  assert(
    test.hitboxRefreshes > fontHitboxes,
    "font style refresh also updates pointer overlays",
  );
  assert.equal(main.cy.zoom(), before.zoom);
  assert.deepEqual(main.cy.pan(), before.pan);
  setRootFontSize(16);
  resizeObservers
    .filter(
      (entry) =>
        !entry.disconnected &&
        entry.targets.some((target) => typographyProbes.has(target)),
    )
    .forEach((entry) => entry.callback());
  assert.equal(
    main.cy.getElementById("a").height(),
    48,
    "computed rem changes restore native node size without a theme toggle",
  );
  for (const width of [800, 468, 320, 468, 1280]) {
    main.size.width = width;
    observer.callback();
    assert.equal(
      main.painted,
      true,
      "each observer delivery completes pixels before paint",
    );
    test.options.layout =
      width < 640 ? "mobile" : width < 1024 ? "compact" : "desktop";
    test.hook.render();
    test.hook.flushFrames(frames);
    assert.equal(
      test.hook.value.displayReady,
      true,
      "resize never hides the graph",
    );
    assert.equal(
      test.hook.value.renderReady,
      true,
      "resize retains the acknowledged element set",
    );
    assert.equal(test.options.cyRef.current, main.cy);
    assert.equal(
      creations,
      1,
      "layout breakpoints retain the original Cytoscape core",
    );
    assert.equal(main.cy.zoom(), before.zoom, "resize preserves user zoom");
    assert.equal(
      main.cy.pan().x - width / 2,
      before.pan.x - 1280 / 2,
      "resize keeps the middle of the user's view in the middle",
    );
  }
  assert.deepEqual(
    main.cy.pan(),
    before.pan,
    "returning to the original size restores the user's view",
  );
  assert.equal(
    main.paints - initialPaints,
    5,
    "one paint per changed size, none for same-size layout effects",
  );
  assert.deepEqual(
    main.cy.elements().map((element) => ({
      id: element.id(),
      data: { ...element.data() },
      position: { ...element.position() },
    })),
    before.elements,
  );
  assert.deepEqual(
    main.cy.$(":selected").map((element) => element.id()),
    before.selection,
  );
  assert.equal(
    test.completedFits.length,
    0,
    "resize never issues a new fit request",
  );
  assert.equal(
    JSON.parse(test.viewportSignatures.at(-1))[3],
    1280,
    "PNG viewport signature follows size",
  );
  assert.equal(
    JSON.parse(test.exportScaleSignatures.at(-1))[0],
    0.73,
    "PNG graph scale retains exact zoom",
  );
  assert.ok(
    test.hitboxRefreshes >= 5,
    "resizes still refresh pointer hitboxes",
  );
  test.options.fitRequest = { id: 7, graph };
  test.hook.render();
  main.renderer.render();
  test.hook.flushFrames(frames);
  assert.deepEqual(
    test.completedFits,
    [7],
    "explicit fit still waits for and acknowledges its paint",
  );
  assert.equal(test.hook.value.displayReady, true);
  const destroyedDensityCallback = [...mediaQueries.at(-1).callbacks][0];
  test.hook.unmount();
  assert.equal(observer.disconnected, true);
  assert.equal(
    mediaQueries.filter((query) => query.callbacks.size).length,
    0,
    "unmount releases every resolution listener",
  );
  const destroyedPaints = main.paints;
  const destroyedQueries = mediaQueries.length;
  canvasWindow.devicePixelRatio = 2;
  destroyedDensityCallback();
  assert.equal(
    main.paints,
    destroyedPaints,
    "late density delivery cannot repaint a destroyed core",
  );
  assert.equal(
    mediaQueries.length,
    destroyedQueries,
    "late density delivery cannot resubscribe after unmount",
  );
  canvasWindow.devicePixelRatio = 1;
}
{
  const test = lifecycleFixture(strictFirst);
  test.hook.replayEffects();
  strictSecond.renderer.render();
  test.hook.flushFrames(frames);
  assert.equal(strictFirst.cy.destroyed(), true);
  assert.equal(test.options.cyRef.current, strictSecond.cy);
  assert.equal(
    test.hook.value.displayReady,
    true,
    "StrictMode replay reveals the replacement core normally",
  );
  assert.equal(test.hook.value.renderReady, true);
  test.hook.unmount();
  assert.equal(strictSecond.cy.destroyed(), true);
}
{
  const { cy } = besidePanel;
  const test = lifecycleFixture(besidePanel);
  assert.equal(
    test.options.panelFitRef.current,
    null,
    "a fit without an open panel uses the whole canvas",
  );

  // The layout panel as it opens at 1280 x 800.
  const panel = { left: 490, right: 862, top: 78, bottom: 567 };
  let openPanel = panel;
  besidePanel.container.closest = () => ({
    querySelector: (selector) =>
      selector.startsWith("[data-editor-panel]") && openPanel
        ? { getBoundingClientRect: () => openPanel }
        : null,
  });
  Object.assign(besidePanel.size, {
    left: 0,
    right: 1280,
    top: 0,
    bottom: 800,
  });
  globalThis.Element = class {
    constructor(graphElement) {
      this.graphElement = graphElement;
    }
    closest() {
      return this.graphElement;
    }
  };
  const press = (graphElement) => new globalThis.Element(graphElement);
  const pointer = (type, target) => listeners.get(type)?.({ type, target });

  let fits = 0;
  const refitOptions = {
    cyRef: test.options.cyRef,
    fitView: () => fits++,
    graph,
    panelFitRef: test.options.panelFitRef,
    panelOpen: false,
  };
  const refit = harness(() => useRefitAfterPanel(refitOptions));
  const setPanel = (open) => {
    refitOptions.panelOpen = open;
    refit.render();
  };
  let fitId = 20;
  const fitBesidePanel = () => {
    openPanel = panel;
    setPanel(true);
    test.options.fitRequest = { id: ++fitId, graph };
    test.hook.render();
    besidePanel.renderer.render();
    test.hook.flushFrames(frames);
    fits = 0;
  };
  const runFrames = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(0));
  };
  refit.render();

  fitBesidePanel();
  const fitted = cy.elements().renderedBoundingBox();
  assert(fitted.x2 <= panel.left - 40, "the graph clears the panel");
  setPanel(false);
  assert.equal(fits, 1, "closing the panel gives the graph the whole canvas");
  setPanel(true);
  setPanel(false);
  assert.equal(fits, 1, "the next panel leaves the view alone");

  fitBesidePanel();
  cy.pan({ x: 5, y: 5 });
  setPanel(false);
  assert.equal(fits, 0, "a view the user moved is kept");

  fitBesidePanel();
  refitOptions.graph = { ...graph, nodes: [...graph.nodes] };
  setPanel(false);
  assert.equal(fits, 0, "an edited graph keeps its view");
  refitOptions.graph = graph;

  fitBesidePanel();
  pointer("pointerdown", press(null));
  setPanel(false);
  assert.equal(fits, 0, "the graph holds still while the canvas is pressed");
  pointer("pointerup", press(null));
  runFrames();
  assert.equal(fits, 1, "the view is refitted once the press is over");

  fitBesidePanel();
  pointer("pointerdown", press({}));
  setPanel(false);
  pointer("pointerup", press({}));
  runFrames();
  assert.equal(fits, 0, "pressing a vertex or edge keeps the view");

  fitBesidePanel();
  pointer("pointerdown", press(null));
  setPanel(false);
  pointer("pointerup", press(null));
  setPanel(true);
  runFrames();
  assert.equal(fits, 0, "switching to another panel postpones the refit");
  setPanel(false);
  assert.equal(fits, 1, "the refit happens when that panel closes");

  // A change of the settings moves the graph from under the panel.
  const changeSettings = () => {
    test.options.fitRequest = { id: ++fitId, graph, scope: "uncovered" };
    test.hook.render();
    besidePanel.renderer.render();
    test.hook.flushFrames(frames);
  };
  const view = () => ({ zoom: cy.zoom(), pan: { ...cy.pan() } });
  const isBeside = () => {
    const { x1, x2 } = cy.elements().renderedBoundingBox();
    return x2 < openPanel.left || x1 > openPanel.right;
  };
  openPanel = null;
  test.options.fitRequest = { id: ++fitId, graph };
  test.hook.render();
  besidePanel.renderer.render();
  test.hook.flushFrames(frames);
  cy.zoom(0.8);
  cy.pan({ x: 560, y: 260 });
  const own = view();
  fits = 0;

  openPanel = panel;
  setPanel(true);
  changeSettings();
  assert(isBeside(), "the changed graph can be seen beside the panel");
  openPanel = { left: 100, right: 520, top: 78, bottom: 567 };
  changeSettings();
  assert(isBeside(), "it steps aside again when another panel covers it");
  setPanel(false);
  assert.deepEqual(view(), own, "closing the panel brings the old view back");
  assert.equal(fits, 0);
  assert.equal(test.options.panelFitRef.current, null);

  fitBesidePanel();
  openPanel = { left: 100, right: 480, top: 78, bottom: 567 };
  changeSettings();
  assert(isBeside());
  setPanel(false);
  assert.equal(fits, 1, "a fit made in between still ends in a full fit");

  refit.unmount();
  test.hook.unmount();
}
assert.equal(
  frames.size,
  0,
  "all render acknowledgement frames are canceled or completed",
);
assert.equal(timeouts.size, 0, "all initial display deadlines are released");
assert.equal(typographyProbes.size, 0, "all font metric probes are removed");
assert(mutationObservers.every((entry) => entry.disconnected));
assert.ok(
  resizeObservers.every((entry) => entry.disconnected),
  "all resize observers disconnect",
);
assert.equal(
  mediaQueries.filter((query) => query.callbacks.size).length,
  0,
  "StrictMode replay also releases all density listeners",
);
console.log(
  "Canvas resize verification passed (CSS-size and DPR-only changes repaint and keep the view, selection, readiness and core identity)",
);

import assert from "node:assert/strict";

import type { Core } from "cytoscape";

import {
  fitGraphToCanvas,
  keepGraphInView,
  uncoverGraph,
} from "../../features/graph-editor/adapters/cytoscape/graph-canvas-fit";
import { MAX_CANVAS_ZOOM } from "../../features/graph-editor/adapters/cytoscape/graph-canvas-viewport";
import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import type { EditorLayout } from "../../features/graph-editor/core/view/types";
import { createCalculationCanvas } from "../fixtures/calculation-canvas";

/** Toolbars that phones show above and below the canvas. */
const TOP = 66;
const BOTTOM = 70;
const PHONE = { width: 390, height: 844 };
const PHONE_TURNED = { width: 844, height: 390 };
const PHONE_KEYBOARD = { width: 390, height: 508 };

type Rect = { left: number; top: number; right: number; bottom: number };

function fixture(
  points: [number, number][],
  initial: { width: number; height: number },
  layout: EditorLayout = "mobile",
) {
  const { cy, renderer } = createCalculationCanvas({
    ...createEmptyGraphModel(),
    nodes: points.map(([x, y], order) => ({
      id: `n${order}`,
      label: String(order),
      order,
      x,
      y,
    })),
    edges: [],
  });
  renderer.flushRenderedStyleQueue();
  const size = { ...initial };
  let typed: Rect | null = null;
  let keyboard = false;
  let panel: Rect | null = null;
  let unfinishedTikz: Rect | null = null;
  const rect = (left: number, top: number, right: number, bottom: number) => ({
    getBoundingClientRect: () => ({
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    }),
  });
  const found = (area: Rect | null) =>
    area && rect(area.left, area.top, area.right, area.bottom);
  const root = {
    querySelector: (selector: string) =>
      selector === "[data-editor-chrome-top]"
        ? rect(0, 0, size.width, TOP)
        : selector === "[data-editor-chrome-bottom]"
          ? rect(0, size.height - BOTTOM, size.width, size.height)
          : selector.startsWith("[data-editor-panel]")
            ? found(panel)
            : selector === "[data-unfinished-tikz]"
              ? found(unfinishedTikz)
              : null,
  };
  const canvas = { querySelector: () => found(typed) };
  const container = {
    ...rect(0, 0, 0, 0),
    childNodes: [],
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      right: size.width,
      bottom: size.height,
      ...size,
    }),
    closest: (selector: string) =>
      selector === "[data-layout]"
        ? root
        : selector === "[data-canvas-ready]"
          ? canvas
          : selector === "[data-keyboard-open='true']" && keyboard
            ? {}
            : null,
  };
  cy.container = () => container as unknown as HTMLElement;
  cy.width = (() => size.width) as Core["width"];
  cy.height = (() => size.height) as Core["height"];
  return {
    cy,
    renderer,
    layout,
    resize(next: { width: number; height: number }) {
      Object.assign(size, next);
      return keepGraphInView(cy, this.layout);
    },
    type(label: Rect | null, open: boolean) {
      typed = label;
      keyboard = open;
    },
    openPanel(next: Rect | null) {
      panel = next;
    },
    showUnfinishedTikz(next: Rect | null) {
      unfinishedTikz = next;
    },
    view: () => ({ zoom: cy.zoom(), pan: { ...cy.pan() } }),
    /** Whether the whole graph clears the toolbars. */
    complete() {
      const box = cy.elements().renderedBoundingBox({ includeLabels: true });
      return (
        box.x1 >= -1 &&
        box.x2 <= size.width + 1 &&
        box.y1 >= TOP - 1 &&
        box.y2 <= size.height - BOTTOM + 1
      );
    },
  };
}

// A tall tree, as it is after loading or drawing it on a phone.
const TREE: [number, number][] = [
  [0, 0],
  [-90, 160],
  [90, 160],
  [-90, 320],
  [90, 480],
];

{
  const phone = fixture(TREE, PHONE);
  fitGraphToCanvas(phone.cy, "mobile");
  assert(phone.complete());
  const portrait = phone.view();

  const fit = phone.resize(PHONE_TURNED);
  assert.deepEqual(fit, { besidePanel: false }, "an untouched fit is refitted");
  assert(phone.complete(), "turning a phone keeps the whole graph in view");
  const turned = phone.view();
  fitGraphToCanvas(phone.cy, "mobile");
  assert.deepEqual(phone.view(), turned, "the refit equals pressing Fit");
  phone.resize(PHONE);
  assert.deepEqual(phone.view(), portrait, "turning back restores the view");

  phone.layout = "desktop";
  phone.resize({ width: 1440, height: 900 });
  assert(
    phone.cy.zoom() > portrait.zoom && phone.cy.zoom() <= MAX_CANVAS_ZOOM,
    "a fit grows with the window",
  );
  phone.cy.destroy();
}

{
  // The user draws at 100%, so the view is their own rather than a fit.
  const phone = fixture(TREE, PHONE);
  fitGraphToCanvas(phone.cy, "mobile");
  phone.cy.zoom(1);
  phone.cy.pan({ x: 160, y: 120 });
  assert(phone.complete());
  const own = phone.view();

  assert.equal(phone.resize(PHONE_TURNED), null);
  assert(phone.complete(), "a graph that was in view as a whole stays so");
  assert(phone.cy.zoom() < 1);
  phone.resize(PHONE);
  assert.deepEqual(phone.view(), own, "turning back restores the user's view");

  phone.resize({ width: 700, height: 1000 });
  assert.equal(phone.cy.zoom(), 1, "a larger window never enlarges that view");
  phone.resize(PHONE);
  assert.deepEqual(phone.view(), own);

  phone.resize(PHONE_TURNED);
  phone.cy.panBy({ x: 30, y: 0 });
  const moved = phone.view();
  phone.resize({ width: 900, height: PHONE_TURNED.height });
  assert.equal(
    phone.cy.pan().x - 900 / 2,
    moved.pan.x - PHONE_TURNED.width / 2,
    "a view the user moved in between becomes the one to keep",
  );
  phone.cy.destroy();
}

{
  // Zoomed in on one part: only the middle of the view can be kept.
  const phone = fixture(TREE, PHONE);
  fitGraphToCanvas(phone.cy, "mobile");
  phone.cy.zoom(3);
  phone.cy.pan({ x: 500, y: -60 });
  assert(!phone.complete());
  const middle = (width: number, height: number) => ({
    x: (width / 2 - phone.cy.pan().x) / 3,
    y: ((TOP + height - BOTTOM) / 2 - phone.cy.pan().y) / 3,
  });
  const before = middle(PHONE.width, PHONE.height);
  phone.resize(PHONE_TURNED);
  const after = middle(PHONE_TURNED.width, PHONE_TURNED.height);
  assert.equal(phone.cy.zoom(), 3);
  assert(Math.abs(after.x - before.x) < 1e-9, "the same part stays in view");
  // The default insets are larger than these toolbars, by the same amount in
  // both orientations.
  assert(Math.abs(after.y - before.y) < 1e-9);
  phone.cy.destroy();
}

{
  // Moving a vertex makes the graph the user's own, but keeps the view.
  const phone = fixture(TREE, PHONE);
  fitGraphToCanvas(phone.cy, "mobile");
  const fitted = phone.view();
  phone.cy.getElementById("n4").position({ x: 60, y: 440 });
  phone.renderer.flushRenderedStyleQueue();
  phone.layout = "desktop";
  assert.equal(phone.resize({ width: 1440, height: 900 }), null);
  assert.equal(
    phone.cy.zoom(),
    fitted.zoom,
    "an edited graph is not enlarged by a larger window",
  );
  phone.layout = "mobile";
  phone.resize(PHONE);
  assert.deepEqual(phone.view(), fitted);
  phone.cy.destroy();
}

{
  // A label near the bottom of a phone would be hidden by the keyboard.
  const phone = fixture(TREE, PHONE);
  fitGraphToCanvas(phone.cy, "mobile");
  const before = phone.view();
  const y = 700;
  phone.type({ left: 170, top: y - 24, right: 220, bottom: y + 24 }, true);
  assert.equal(phone.resize(PHONE_KEYBOARD), null);
  assert.equal(phone.cy.zoom(), before.zoom, "typing never changes the zoom");
  const shift = phone.cy.pan().y - before.pan.y;
  assert(
    y + 24 + shift <= PHONE_KEYBOARD.height - BOTTOM,
    "the label being typed moves above the keyboard",
  );
  assert.equal(phone.cy.pan().x, before.pan.x);

  // The new label makes its vertex wider.
  phone.cy.getElementById("n4").style({ width: 160 });
  phone.renderer.flushRenderedStyleQueue();
  phone.type(null, false);
  phone.resize(PHONE);
  assert.deepEqual(
    phone.view(),
    before,
    "closing the keyboard puts the graph back where it was",
  );

  // A label that the keyboard does not cover stays put.
  phone.type({ left: 170, top: 176, right: 220, bottom: 224 }, true);
  phone.resize(PHONE_KEYBOARD);
  assert.deepEqual(phone.view(), before);
  // So does the graph behind a panel with a text field.
  phone.type(null, true);
  phone.resize({ width: 390, height: 480 });
  assert.deepEqual(phone.view(), before);
  phone.cy.destroy();
}

{
  // A blank canvas keeps its origin in the middle, ready for the first vertex.
  const blank = fixture([], PHONE);
  fitGraphToCanvas(blank.cy, "mobile");
  blank.resize(PHONE_TURNED);
  assert.equal(blank.cy.pan().x, PHONE_TURNED.width / 2);
  assert.equal(blank.cy.zoom(), 1);
  assert.equal(blank.resize({ width: 0, height: 0 }), null);
  assert.equal(
    blank.cy.pan().x,
    PHONE_TURNED.width / 2,
    "hidden canvases wait",
  );
  blank.cy.destroy();
}

{
  // The settings as they open at 1280 x 800, over the middle of the canvas.
  const WINDOW = { width: 1280, height: 800 };
  const settings = { left: 590, top: 78, right: 930, bottom: 470 };
  const desktop = fixture(TREE, WINDOW, "desktop");
  const { cy } = desktop;
  const isClear = () => {
    const box = cy.elements().renderedBoundingBox({ includeLabels: true });
    return (
      box.x2 < settings.left ||
      box.x1 > settings.right ||
      box.y1 > settings.bottom
    );
  };
  fitGraphToCanvas(cy, "desktop");
  const fitted = desktop.view();
  assert.equal(uncoverGraph(cy, "desktop"), null, "nothing covers the graph");

  desktop.openPanel(settings);
  assert(!isClear());
  const back = uncoverGraph(cy, "desktop");
  assert(back && isClear() && desktop.complete(), "the graph steps aside");
  assert.equal(
    uncoverGraph(cy, "desktop"),
    null,
    "a graph beside the panel stays where it is",
  );
  back();
  assert.deepEqual(desktop.view(), fitted, "and comes back as it was");

  uncoverGraph(cy, "desktop");
  desktop.openPanel(null);
  desktop.resize({ width: 1440, height: 900 });
  desktop.resize(WINDOW);
  assert.deepEqual(
    desktop.view(),
    fitted,
    "a resize leaves the detour as well",
  );

  // The user's own view of the whole graph is never enlarged.
  cy.zoom(0.5);
  cy.pan({ x: 700, y: 150 });
  const own = desktop.view();
  desktop.openPanel(settings);
  const backToOwn = uncoverGraph(cy, "desktop");
  assert(backToOwn && isClear());
  assert.equal(cy.zoom(), own.zoom);
  backToOwn();
  assert.deepEqual(desktop.view(), own);
  uncoverGraph(cy, "desktop");
  desktop.openPanel(null);
  desktop.resize({ width: 1000, height: 800 });
  desktop.resize(WINDOW);
  assert.deepEqual(desktop.view(), own);

  // Zoomed in on one part, there is no whole graph to show.
  cy.zoom(3);
  const detail = desktop.view();
  desktop.openPanel(settings);
  assert.equal(uncoverGraph(cy, "desktop"), null);
  assert.deepEqual(desktop.view(), detail);

  // A panel that leaves no room beside it stays on top of the graph.
  desktop.openPanel(null);
  fitGraphToCanvas(cy, "desktop");
  const full = desktop.view();
  desktop.openPanel({ left: 200, top: 78, right: 1100, bottom: 700 });
  assert.equal(uncoverGraph(cy, "desktop"), null);
  assert.deepEqual(desktop.view(), full);
  cy.destroy();
}

{
  // The way back to unfinished TikZ takes up a corner below the toolbar.
  const button = { left: 12, top: 74, right: 157, bottom: 118 };
  const reach = (points: [number, number][]) => {
    const phone = fixture(points, PHONE);
    fitGraphToCanvas(phone.cy, "mobile");
    const alone = phone.view();
    phone.showUnfinishedTikz(button);
    fitGraphToCanvas(phone.cy, "mobile");
    const isCovered = phone.cy.nodes().some((node) => {
      const box = node.renderedBoundingBox({ includeLabels: false });
      return box.x1 < button.right && box.y1 < button.bottom;
    });
    assert(!isCovered && phone.complete(), "the button hides no vertex");
    const besideIt = phone.view();
    phone.cy.destroy();
    return { alone, besideIt };
  };
  const tree = reach(TREE);
  assert.deepEqual(tree.besideIt, tree.alone, "a free corner changes nothing");
  // As tall as the screen, with a vertex in that corner.
  const column = reach([
    [0, 0],
    [120, 0],
    [0, 900],
    [120, 900],
  ]);
  assert(column.besideIt.zoom < column.alone.zoom);
}

console.log(
  "Canvas view verification passed (turning a phone, resizing a window, opening the keyboard and changing a setting keep the graph in view)",
);

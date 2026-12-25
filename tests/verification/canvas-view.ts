import assert from "node:assert/strict";

import type { Core } from "cytoscape";

import {
  fitGraphToCanvas,
  keepGraphInView,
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
  const root = {
    querySelector: (selector: string) =>
      selector === "[data-editor-chrome-top]"
        ? rect(0, 0, size.width, TOP)
        : selector === "[data-editor-chrome-bottom]"
          ? rect(0, size.height - BOTTOM, size.width, size.height)
          : null,
  };
  const canvas = {
    querySelector: () =>
      typed && rect(typed.left, typed.top, typed.right, typed.bottom),
  };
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

console.log(
  "Canvas view verification passed (turning a phone, resizing a window and opening the keyboard keep the graph in view)",
);

import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as React from "react";

let element;
const effects = [];
const states = [];
let cursor = 0;
mock.module("react", () => ({
  ...React,
  useRef: () => ({ current: element }),
  useLayoutEffect: (effect) => effects.push(effect),
  useId: () => "creation-description",
  useState: (initial) => {
    const index = cursor++;
    if (!(index in states)) states[index] = initial;
    return [
      states[index],
      (value) => {
        states[index] = value;
      },
    ];
  },
}));
mock.module("@/features/graph-editor/i18n/I18nProvider.tsx", () => ({
  useI18n: () => ({ locale: "en" }),
}));
const { useEditorChromeBounds } =
  await import("@/features/graph-editor/ui/chrome/editor-chrome-bounds.ts");
const {
  measureEditorChromeInsets,
  measureInsetsBesidePanel,
  openPanelCoversGraph,
  readEditorChromeInsets,
} =
  await import("@/features/graph-editor/adapters/browser/editor-chrome-insets.ts");
const { NodeCreationAction } =
  await import("@/features/graph-editor/ui/chrome/NodeCreationAction.tsx");
const { findNodeCreationPosition } =
  await import("@/features/graph-editor/canvas/graph-canvas-node-creation.ts");
const { createEmptyGraphModel } =
  await import("@/features/graph-editor/core/graph/graph-factory.ts");

const viewport = { top: 100, bottom: 944, height: 844 };
let topRect = { top: 118, bottom: 280, height: 162 };
let bottomRect = { top: 768, bottom: 920, height: 152 };
const values = new Map();
let writes = 0;
const top = { getBoundingClientRect: () => topRect, closest: () => root };
const bottom = { getBoundingClientRect: () => bottomRect, closest: () => root };
const nodeAction = {
  getBoundingClientRect: () => ({ top: 620, bottom: 728, height: 108 }),
};
const root = {
  getBoundingClientRect: () => viewport,
  querySelector: (selector) =>
    selector === "[data-editor-chrome-top]"
      ? top
      : selector === "[data-editor-chrome-bottom]"
        ? bottom
        : selector === "[data-node-creation-action][data-visible]"
          ? nodeAction
          : null,
  style: {
    getPropertyValue: (name) => values.get(name) ?? "",
    setProperty: (name, value) => {
      writes++;
      values.set(name, value);
    },
    removeProperty: (name) => values.delete(name),
  },
};
const observers = [];
globalThis.ResizeObserver = class {
  constructor(update) {
    this.update = update;
    this.observed = [];
    observers.push(this);
  }
  observe(target) {
    this.observed.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
};
const canvas = { closest: () => root, getBoundingClientRect: () => viewport };
assert.deepEqual(readEditorChromeInsets(canvas), { top: 180, bottom: 176 });
const switching = {
  ...root,
  querySelector: (selector) =>
    selector === "[data-tikz-graph-toolbar]"
      ? { getBoundingClientRect: () => ({ top: 288, height: 56, bottom: 344 }) }
      : root.querySelector(selector),
};
assert.deepEqual(
  readEditorChromeInsets({ ...canvas, closest: () => switching }),
  { top: 244, bottom: 176 },
  "phone graph fits below the TikZ switcher and above the drawing controls",
);
const withSelection = {
  ...switching,
  querySelector: (selector) =>
    selector === "[data-mobile-selection-bar]"
      ? { getBoundingClientRect: () => ({ top: 702, height: 54, bottom: 756 }) }
      : switching.querySelector(selector),
};
assert.deepEqual(
  readEditorChromeInsets({ ...canvas, closest: () => withSelection }),
  { top: 244, bottom: 242 },
  "the highlighted edge's controls leave the selected graph visible",
);
assert.deepEqual(
  readEditorChromeInsets(canvas, { includeCanvasControls: true }),
  { top: 180, bottom: 324 },
  "fit alone reserves the visible node action",
);
const desktopViewport = { top: 0, bottom: 1080, height: 1080 };
const desktopCanvas = {
  getBoundingClientRect: () => desktopViewport,
  closest: () => ({
    querySelector: (selector) =>
      selector === "[data-canvas-zoom-controls]"
        ? {
            getBoundingClientRect: () => ({
              top: 963,
              bottom: 1044,
              height: 81,
            }),
          }
        : null,
  }),
};
assert.deepEqual(readEditorChromeInsets(desktopCanvas), { top: 0, bottom: 0 });
assert.deepEqual(
  readEditorChromeInsets(desktopCanvas, { includeCanvasControls: true }),
  { top: 0, bottom: 117 },
  "desktop24px zoom surface extends81px plus36px bottom offset",
);
assert.deepEqual(measureEditorChromeInsets(viewport), { top: 0, bottom: 0 });

const area = (x1, y1, x2, y2) => ({
  left: x1,
  top: y1,
  right: x2,
  bottom: y2,
  width: x2 - x1,
  height: y2 - y1,
});
const controls = { top: 78, bottom: 117 };
for (const [name, canvasArea, panelArea, expected] of [
  [
    "layouts at 1280px",
    area(0, 0, 1280, 800),
    area(490, 78, 862, 567),
    { ...controls, left: 0, right: 790 },
  ],
  [
    "a panel at the left edge",
    area(0, 0, 1280, 800),
    area(16, 78, 280, 400),
    { ...controls, left: 280, right: 0 },
  ],
  [
    "a portrait tablet",
    area(0, 0, 820, 1180),
    area(259, 78, 631, 567),
    { ...controls, top: 567, left: 0, right: 0 },
  ],
])
  assert.deepEqual(
    measureInsetsBesidePanel(canvasArea, panelArea, controls),
    { ...expected, besidePanel: true },
    `${name}: the graph goes to the largest free area`,
  );
assert.equal(
  measureInsetsBesidePanel(
    area(0, 0, 800, 900),
    area(259, 78, 631, 567),
    controls,
  ),
  null,
  "a narrow window has no readable area beside the panel",
);

function canvasWithPanel(canvasArea, panelArea) {
  const layoutRoot = {
    querySelector: (selector) =>
      selector.startsWith("[data-editor-panel]") &&
      selector.includes("[data-panel-state='open']") &&
      selector.includes(":not([aria-modal])") &&
      panelArea
        ? { getBoundingClientRect: () => panelArea }
        : null,
  };
  return {
    closest: () => layoutRoot,
    getBoundingClientRect: () => canvasArea,
  };
}
const beside = canvasWithPanel(area(0, 0, 1280, 800), area(490, 78, 862, 567));
assert.deepEqual(
  readEditorChromeInsets(beside, { includeCanvasControls: true }),
  { top: 0, bottom: 0, left: 0, right: 790, besidePanel: true },
  "fitting reserves the side an open panel covers",
);
assert.deepEqual(
  readEditorChromeInsets(beside),
  { top: 0, bottom: 0 },
  "only fitting avoids the panel",
);
for (const [canvasElement, covers] of [
  [beside, false],
  [canvasWithPanel(area(0, 0, 800, 700), area(259, 78, 631, 567)), true],
  [canvasWithPanel(area(0, 0, 800, 700), null), false],
]) {
  globalThis.document = { querySelector: () => canvasElement };
  assert.equal(openPanelCoversGraph(), covers);
}
delete globalThis.document;

element = top;
function ChromeBoundsFixture(position) {
  return useEditorChromeBounds(position);
}
ChromeBoundsFixture("top");
const cleanTop = effects.pop()();
element = bottom;
ChromeBoundsFixture("bottom");
const cleanBottom = effects.pop()();
assert.equal(values.get("--ge-top-chrome-bottom"), "180px");
assert.equal(values.get("--ge-mobile-controls-bottom"), "188px");
assert(
  observers.every((observer) => observer.observed.includes(root)),
  "both toolbar observers track main viewport resizing",
);
const priorWrites = writes;
observers.forEach((observer) => observer.update());
assert.equal(
  writes,
  priorWrites,
  "unchanged measurements do not republish layout variables",
);
topRect = { top: 118, bottom: 316, height: 198 };
bottomRect = { top: 688, bottom: 920, height: 232 };
observers.forEach((observer) => observer.update());
assert.equal(values.get("--ge-top-chrome-bottom"), "216px");
assert.equal(values.get("--ge-mobile-controls-bottom"), "268px");

const insets = readEditorChromeInsets(canvas);
const position = findNodeCreationPosition(
  createEmptyGraphModel(),
  { width: 320, height: 844, zoom: 1, pan: { x: 0, y: 0 } },
  "mobile",
  { nodeSize: 72, newNodeWidth: 72, actionHeight: 96, viewportInsets: insets },
);
assert(position);
assert(position.y - 36 >= insets.top + 12);
assert(
  position.y + 36 <= 844 - insets.bottom - 96 - 24,
  "placement clears the actual wrapped controls and action",
);
assert.equal(
  findNodeCreationPosition(
    createEmptyGraphModel(),
    { width: 320, height: 390, zoom: 1, pan: { x: 0, y: 0 } },
    "mobile",
    {
      nodeSize: 72,
      newNodeWidth: 72,
      actionHeight: 80,
      viewportInsets: { top: 196, bottom: 176 },
    },
  ),
  null,
  "no-space viewport cannot create an obscured node",
);
cleanTop();
cleanBottom();
assert.equal(values.size, 0);
assert(observers.every((observer) => observer.disconnected));

let success = false;
const heights = [];
function action() {
  cursor = 0;
  return NodeCreationAction({
    mobile: true,
    onAddNode: (height) => {
      heights.push(height);
      return success ? { id: "added", label: "0", order: 0, x: 0, y: 0 } : null;
    },
  });
}
function clickAction() {
  action().props.children[0].props.onClick({
    currentTarget: { getBoundingClientRect: () => ({ height: 96 }) },
  });
}
clickAction();
let rendered = action();
let status = rendered.props.children[2];
assert(status.props.children.includes("Could not add a node"));
assert.equal(
  status.props.tabIndex,
  0,
  "overflowed feedback can receive keyboard focus",
);
assert.equal(status.props.role, "status");
assert.equal(status.props["aria-live"], "polite");
assert.match(status.props.className, /overflow-y-auto/);
assert.match(
  status.props.className,
  /\[scrollbar-gutter:stable\]/,
  "a vertical scrollbar must have space before the message wraps",
);
assert.match(status.props.className, /\[overflow-wrap:anywhere\]/);
assert.equal(
  rendered.props.children[0].props["aria-describedby"],
  `creation-description ${status.props.id}`,
  "retry keeps the failure associated with the creation action",
);
let stopped = false;
let prevented = false;
status.props.onKeyDown({
  key: "ArrowDown",
  stopPropagation: () => {
    stopped = true;
  },
  preventDefault: () => {
    prevented = true;
  },
});
assert(stopped, "scrolling feedback does not nudge selected graph nodes");
assert(!prevented, "native keyboard scrolling remains available");
success = true;
clickAction();
rendered = action();
status = rendered.props.children[2];
assert.equal(
  status.props.className,
  "sr-only",
  "successful retry clears the visible failure",
);
assert.equal(status.props.tabIndex, undefined);
assert.equal(
  rendered.props.children[0].props["aria-describedby"],
  "creation-description",
);
assert.deepEqual(
  heights,
  [96, 96],
  "creation receives the measured button height on every activation",
);

console.log(
  "Chrome bounds passed (wrapping, viewport resize, numeric placement insets, no-space feedback and measured action height)",
);

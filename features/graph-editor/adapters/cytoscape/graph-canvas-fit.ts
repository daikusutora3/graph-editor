import type { Core, Position } from "cytoscape";

import { clamp } from "../../core/graph/graph-utils";
import type { EditorLayout } from "../../core/view/types";
import {
  readEditorChromeInsets,
  readOpenPanel,
  readTypedLabelAboveKeyboard,
  readUnfinishedTikzButton,
} from "../browser/editor-chrome-insets";
import {
  applyViewport,
  fitGraphToAvailableViewport,
  graphViewportInsets,
} from "./graph-canvas-viewport";

type Box = { x1: number; y1: number; x2: number; y2: number };
type View = { zoom: number; pan: Position };

/** A view together with the canvas it was seen on. */
type Snapshot = View & {
  width: number;
  height: number;
  /** The part of the canvas that the toolbars leave free. */
  area: Box;
};

type CanvasView = {
  /**
   * The last view that a fit or the user chose. Every resize starts from it, so
   * the opposite one (turning a phone back, closing the keyboard) restores it.
   */
  chosen: Snapshot;
  /** What the resizes since then have made of it. */
  current: Snapshot;
  /** Extent of the graph when it was fitted. Null for the user's own view. */
  fitted: Box | null;
};

/** Rounding must not make a graph that fills the free area count as cut off. */
const TOLERANCE_PX = 1;
const TYPED_LABEL_MARGIN_PX = 8;

const views = new WeakMap<Core, CanvasView>();

/**
 * Fits the graph into the area that toolbars and an open panel leave free.
 * Returns whether a panel narrowed that area.
 */
export function fitGraphToCanvas(cy: Core, layout: EditorLayout) {
  const insets = fitGraphToFreeArea(cy, layout);
  const snapshot = takeSnapshot(cy, layout);
  views.set(cy, {
    chosen: snapshot,
    current: snapshot,
    fitted: graphBounds(cy),
  });
  return insets?.besidePanel === true;
}

/** Fits the graph below a floating button if one of its nodes would be under it. */
function fitGraphToFreeArea(cy: Core, layout: EditorLayout, maxZoom?: number) {
  const container = cy.container();
  if (!container) return undefined;
  const insets = readEditorChromeInsets(container, {
    includeCanvasControls: true,
  });
  fitGraphToAvailableViewport(cy, layout, insets, maxZoom);
  const button = readUnfinishedTikzButton(container);
  if (button) {
    const view = { zoom: cy.zoom(), pan: cy.pan() };
    const isCovered = cy
      .nodes()
      .some((node) => overlaps(button, project(node.boundingBox(), view)));
    if (isCovered)
      fitGraphToAvailableViewport(
        cy,
        layout,
        { ...insets, top: button.y2 },
        maxZoom,
      );
  }
  return insets;
}

/** Whether the area that toolbars leave free shows the whole graph. */
export function isGraphInView(cy: Core, layout: EditorLayout) {
  const snapshot = takeSnapshot(cy, layout);
  return contains(snapshot.area, project(graphBounds(cy), snapshot));
}

/** Zooms out just enough to show elements that were added out of view. */
export function makeRoomForGraph(cy: Core, layout: EditorLayout) {
  if (isGraphInView(cy, layout)) return;
  fitGraphToFreeArea(cy, layout, cy.zoom());
  const snapshot = takeSnapshot(cy, layout);
  views.set(cy, {
    chosen: snapshot,
    current: snapshot,
    fitted: graphBounds(cy),
  });
}

/**
 * Moves a graph that is completely in view out from under the open panel, where
 * there is room beside it. The view chosen before stays the one that a resize
 * goes back to. Returns how to go back at once, or null if nothing has moved.
 */
export function uncoverGraph(cy: Core, layout: EditorLayout) {
  const container = cy.container();
  const panel = container && readOpenPanel(container);
  if (!panel) return null;
  const before = takeSnapshot(cy, layout);
  const canvas = { x1: 0, y1: 0, x2: before.width, y2: before.height };
  if (
    !contains(canvas, project(graphBounds(cy), before)) ||
    !cy
      .elements()
      .some((element) =>
        overlaps(panel, project(element.boundingBox(), before)),
      ) ||
    !readEditorChromeInsets(container, { includeCanvasControls: true })
      .besidePanel
  )
    return null;
  const last = views.get(cy);
  const chosen = last
    ? chosenView(last, before)
    : { chosen: before, fitted: null };
  fitGraphToFreeArea(cy, layout, before.zoom);
  views.set(cy, { ...chosen, current: takeSnapshot(cy, layout) });
  return () => {
    applyViewport(cy, before);
    views.set(cy, { ...chosen, current: before });
  };
}

/**
 * Adapts the view to a canvas whose size or toolbars have changed. A fit that
 * nobody has touched is fitted again. Any other view keeps its zoom and its
 * middle, and a graph that was completely in view stays completely in view.
 * Returns the result of a new fit, or null.
 */
export function keepGraphInView(cy: Core, layout: EditorLayout) {
  const now = takeSnapshot(cy, layout);
  if (now.width < 2 || now.height < 2) return null;
  const last = views.get(cy);
  if (!last) {
    views.set(cy, { chosen: now, current: now, fitted: null });
    return null;
  }
  if (sameCanvas(last.current, now)) return null;

  const container = cy.container();
  const { chosen, fitted } = chosenView(last, now);
  const remember = () =>
    views.set(cy, { chosen, current: takeSnapshot(cy, layout), fitted });

  const typedLabel = container && readTypedLabelAboveKeyboard(container);
  if (typedLabel) {
    if (typedLabel.bounds) scrollIntoArea(cy, typedLabel.bounds, now.area);
    remember();
    return null;
  }

  const bounds = graphBounds(cy);
  if (fitted && sameBox(fitted, bounds))
    return { besidePanel: fitGraphToCanvas(cy, layout) };

  const view = sameCanvas(chosen, now)
    ? chosen
    : {
        zoom: chosen.zoom,
        pan: {
          x: chosen.pan.x + middle(now.area).x - middle(chosen.area).x,
          y: chosen.pan.y + middle(now.area).y - middle(chosen.area).y,
        },
      };
  applyViewport(cy, view);
  if (
    contains(chosen.area, project(bounds, chosen)) &&
    !contains(now.area, project(bounds, view))
  )
    fitGraphToFreeArea(cy, layout, chosen.zoom);
  remember();
  return null;
}

/** The last chosen view, which is the one now if the user has moved it. */
function chosenView({ chosen, current, fitted }: CanvasView, now: View) {
  return sameView(current, now)
    ? { chosen, fitted }
    : { chosen: { ...current, zoom: now.zoom, pan: now.pan }, fitted: null };
}

/** Moves the view just enough to show a label that is being typed. */
function scrollIntoArea(cy: Core, label: Box, area: Box) {
  const span = label.y2 - label.y1 + TYPED_LABEL_MARGIN_PX * 2;
  const y = middle(label).y;
  const target =
    span >= area.y2 - area.y1
      ? middle(area).y
      : clamp(y, area.y1 + span / 2, area.y2 - span / 2);
  if (target !== y) cy.panBy({ x: 0, y: target - y });
}

function takeSnapshot(cy: Core, layout: EditorLayout): Snapshot {
  const container = cy.container();
  const width = cy.width();
  const height = cy.height();
  const insets = graphViewportInsets(
    { width, height },
    layout,
    container ? readEditorChromeInsets(container) : undefined,
  );
  return {
    zoom: cy.zoom(),
    pan: { ...cy.pan() },
    width,
    height,
    area: {
      x1: insets.left,
      y1: insets.top,
      x2: width - insets.right,
      y2: height - insets.bottom,
    },
  };
}

function graphBounds(cy: Core): Box {
  const { x1, y1, x2, y2 } = cy.elements().boundingBox({ includeLabels: true });
  return { x1, y1, x2, y2 };
}

function project(box: Box, { zoom, pan }: View): Box {
  return {
    x1: box.x1 * zoom + pan.x,
    y1: box.y1 * zoom + pan.y,
    x2: box.x2 * zoom + pan.x,
    y2: box.y2 * zoom + pan.y,
  };
}

function contains(outer: Box, inner: Box) {
  return (
    inner.x1 >= outer.x1 - TOLERANCE_PX &&
    inner.y1 >= outer.y1 - TOLERANCE_PX &&
    inner.x2 <= outer.x2 + TOLERANCE_PX &&
    inner.y2 <= outer.y2 + TOLERANCE_PX
  );
}

function overlaps(a: Box, b: Box) {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

function middle(box: Box): Position {
  return { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 };
}

function sameBox(a: Box, b: Box) {
  return a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;
}

function sameView(a: View, b: View) {
  return a.zoom === b.zoom && a.pan.x === b.pan.x && a.pan.y === b.pan.y;
}

function sameCanvas(a: Snapshot, b: Snapshot) {
  return (
    a.width === b.width && a.height === b.height && sameBox(a.area, b.area)
  );
}

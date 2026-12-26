import assert from "node:assert/strict";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  fitGraphToAvailableViewport,
  centerGraphOrigin,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-viewport";

{
  const tall = {
    ...createEmptyGraphModel(),
    nodes: [0, 300, 600].map((y, order) => ({
      id: `tall-${order}`,
      label: String(order),
      order,
      x: 0,
      y,
    })),
    edges: [],
  };
  const { cy, renderer } = createCalculationCanvas(tall);
  cy.nodes().style({ width: 72, height: 72 });
  renderer.flushRenderedStyleQueue();
  cy.container = () => ({
    childNodes: [],
    getBoundingClientRect: () => ({ width: 320, height: 900 }),
  });
  const positions = cy.nodes().map((node) => ({ ...node.position() }));
  // A tenth of the 296px that the toolbars leave free across the canvas.
  const padding = 29.6;
  for (const bottom of [176, 269]) {
    fitGraphToAvailableViewport(cy, "mobile", { top: 196, bottom });
    const bounds = cy.elements().renderedBoundingBox({ includeLabels: true });
    assert(bounds.y1 >= 196 + padding - 1e-5, "fit clears actual top rows");
    assert(
      bounds.y2 <= 900 - bottom - padding + 1e-5,
      "fit clears actual bottom toolbar and visible action",
    );
    assert(
      bounds.x1 >= 12 + padding - 1e-5 &&
        bounds.x2 <= 320 - 12 - padding + 1e-5,
    );
  }
  assert.deepEqual(
    cy.nodes().map((node) => ({ ...node.position() })),
    positions,
    "fit preserves graph coordinates",
  );
  const camera = { zoom: cy.zoom(), pan: { ...cy.pan() } };
  fitGraphToAvailableViewport(cy, "mobile", { top: 700, bottom: 300 });
  assert.deepEqual(
    { zoom: cy.zoom(), pan: { ...cy.pan() } },
    camera,
    "unavailable measured space preserves the camera",
  );
  cy.elements().remove();
  centerGraphOrigin(cy, "mobile", { top: 196, bottom: 176 });
  assert.deepEqual(
    cy.pan(),
    { x: 160, y: 460 },
    "empty origin uses measured viewport center",
  );
  cy.destroy();
}

{
  const spread = {
    ...createEmptyGraphModel(),
    nodes: [
      [0, 0],
      [2000, 0],
      [0, 900],
      [2000, 900],
    ].map(([x, y], order) => ({
      id: `corner-${order}`,
      label: String(order),
      order,
      x,
      y,
    })),
    edges: [],
  };
  const { cy, renderer } = createCalculationCanvas(spread);
  cy.nodes().style({ width: 72, height: 72 });
  renderer.flushRenderedStyleQueue();
  cy.container = () => ({
    childNodes: [],
    getBoundingClientRect: () => ({ width: 1920, height: 1080 }),
  });
  fitGraphToAvailableViewport(cy, "desktop", { top: 104, bottom: 0 });
  assert(
    cy.elements().renderedBoundingBox().y2 > 963,
    "default bottom clearance can overlap the enlarged zoom surface",
  );
  fitGraphToAvailableViewport(cy, "desktop", { top: 104, bottom: 117 });
  const fitted = cy.elements().renderedBoundingBox();
  assert(
    fitted.y2 <= 963 - 48 + 1e-5,
    "measured desktop zoom surface keeps48px fit padding",
  );
  assert(fitted.y1 >= 104 + 48 - 1e-5);
  fitGraphToAvailableViewport(cy, "desktop", {
    top: 104,
    bottom: 117,
    left: 0,
    right: 1146,
  });
  const left = cy.elements().renderedBoundingBox();
  assert(
    left.x1 >= 16 + 48 - 1e-5 && left.x2 <= 1920 - 1146 - 48 + 1e-5,
    "a panel on the right leaves the graph on its left",
  );
  fitGraphToAvailableViewport(cy, "desktop", {
    top: 104,
    bottom: 117,
    left: 1146,
    right: 0,
  });
  const right = cy.elements().renderedBoundingBox();
  assert(
    right.x1 >= 1146 + 48 - 1e-5 && right.x2 <= 1920 - 16 - 48 + 1e-5,
    "a panel on the left leaves the graph on its right",
  );
  cy.destroy();
}

console.log("Canvas viewport fit verification passed");

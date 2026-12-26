import assert from "node:assert/strict";
import { resizeCytoscapeCanvas } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-resize";
import { installResizeEnvironment } from "@/tests/fixtures/canvas-resize.mjs";

const { createCanvasFixture, canvasWindow } = installResizeEnvironment();
const baseline = createCanvasFixture();
const dirtyCanvas = createCanvasFixture();
const batchedCanvas = createCanvasFixture();
baseline.size.width = 468;
baseline.cy.resize();
assert.equal(
  baseline.painted,
  false,
  "old resize clears the visible backing stores",
);
assert.equal(
  baseline.pendingPaint,
  true,
  "old resize only queues a later paint",
);
baseline.renderer.render();
baseline.size.width = 320;
resizeCytoscapeCanvas(baseline.cy);
assert.equal(
  baseline.painted,
  true,
  "changed canvas is repainted before resize returns",
);
const paintedCount = baseline.paints;
resizeCytoscapeCanvas(baseline.cy);
assert.equal(
  baseline.paints,
  paintedCount,
  "unchanged dimensions do not repaint",
);
canvasWindow.devicePixelRatio = 2;
resizeCytoscapeCanvas(baseline.cy);
assert.equal(baseline.renderer.canvasWidth, 640);
assert.equal(
  baseline.painted,
  true,
  "density-only resize repaints the reset backing stores",
);
baseline.cy.destroy();
resizeCytoscapeCanvas(baseline.cy);
assert.equal(baseline.paints, paintedCount + 1, "destroyed cores cannot paint");
canvasWindow.devicePixelRatio = 1;
dirtyCanvas.cy.getElementById("a").data("label", "Changed before resize");
dirtyCanvas.size.width = 468;
resizeCytoscapeCanvas(dirtyCanvas.cy);
assert.equal(
  dirtyCanvas.paintedLabel,
  "Changed before resize",
  "same-frame style edits invalidate cached layers before synchronous paint",
);
dirtyCanvas.cy.destroy();
batchedCanvas.cy.startBatch();
batchedCanvas.size.width = 468;
resizeCytoscapeCanvas(batchedCanvas.cy);
assert.equal(
  batchedCanvas.paints,
  0,
  "an open batch does not paint partial edits",
);
assert.equal(
  batchedCanvas.painted,
  true,
  "batched resize retains pixels until renderer notification",
);
batchedCanvas.cy.endBatch();
assert.equal(
  batchedCanvas.pendingPaint,
  true,
  "batch completion retains its normal deferred paint",
);
batchedCanvas.cy.destroy();

console.log("Canvas backing store repaint verification passed");

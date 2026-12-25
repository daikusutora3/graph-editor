import assert from "node:assert/strict";

import { getCytoscapeElement } from "../../features/graph-editor/adapters/cytoscape/cytoscape-ids";
import {
  nodeHitAreaSize,
  readNodeHitboxes,
  type NodeHitbox,
} from "../../features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { contextMenuPosition } from "../../features/graph-editor/canvas/context-menu-position";
import { edgeDraftSegment } from "../../features/graph-editor/canvas/graph-canvas-edge-draft";
import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import { createCalculationCanvas } from "../fixtures/calculation-canvas";

const close = (actual: number, expected: number) =>
  Math.abs(actual - expected) < 0.01;

{
  // The areas also draw the focus ring and the ring of an edge's source.
  const graph = {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "short", label: "1", order: 0, x: 0, y: 0 },
      { id: "long", label: "start of the route", order: 1, x: 300, y: 0 },
    ],
    edges: [],
  };
  const { cy, renderer } = createCalculationCanvas(graph);
  getCytoscapeElement(cy, "long").style({
    width: 200,
    shape: "round-rectangle",
  });
  renderer.flushRenderedStyleQueue();

  for (const zoom of [0.3, 1, 1.5]) {
    cy.zoom(zoom);
    const [short, long] = readNodeHitboxes(cy, graph) as [
      NodeHitbox,
      NodeHitbox,
    ];
    for (const use of ["select", "connect"] as const) {
      const round = nodeHitAreaSize(short, use);
      const wide = nodeHitAreaSize(long, use);
      assert.equal(
        round.width,
        round.height,
        `${use} at ${zoom}: a round vertex gets a round area`,
      );
      assert(round.width >= 44, `${use} at ${zoom}: large enough for touch`);
      for (const [node, area] of [
        [short, round],
        [long, wide],
      ] as const)
        assert(
          area.width > node.width && area.height > node.height,
          `${use} at ${zoom}: the ring stays outside ${node.id}`,
        );
      assert.equal(wide.height, round.height);
    }
  }
  cy.destroy();
}

{
  const source = { id: "a", label: "", x: 100, y: 100, width: 75, height: 75 };
  const target = { ...source, id: "b", x: 400, width: 200 };
  const reach = nodeHitAreaSize(source, "connect").width / 2;

  assert.deepEqual(
    edgeDraftSegment(source, { x: 400, y: 100 }),
    { source: { x: 100 + reach, y: 100 }, target: { x: 400, y: 100 } },
    "the draft line runs from the vertex border to the pointer",
  );
  const across = edgeDraftSegment(source, target, target);
  const down = edgeDraftSegment(
    { ...source, x: target.x, y: -200 },
    target,
    target,
  );
  const area = nodeHitAreaSize(target, "connect");
  assert(
    across && close(across.target.x, target.x - area.width / 2),
    "over a vertex the line stops at its border instead of its label",
  );
  assert(down && close(down.target.y, target.y - area.height / 2));
  assert.equal(
    edgeDraftSegment(source, source, source),
    null,
    "a self-loop draws no line over the label",
  );
}

{
  const phone = { width: 360, height: 740 };
  const toolbars = { top: 68, bottom: 84 };
  const menu = { width: 224, height: 112 };
  const place = (left: number, top: number, size = menu, canvas = phone) =>
    contextMenuPosition(
      { left, top, width: 72, height: 72 },
      size,
      canvas,
      toolbars,
    );

  assert.deepEqual(place(20, 300), { x: 100, y: 300 }, "beside the vertex");
  assert.deepEqual(place(270, 300), { x: 38, y: 300 }, "or on its left");
  assert.deepEqual(
    place(144, 300),
    { x: 68, y: 380 },
    "below it when a phone has no room beside it",
  );
  assert.deepEqual(place(144, 540), { x: 68, y: 420 }, "or above it");
  assert.equal(place(20, 30).y, 76, "never behind the toolbar");
  assert.equal(place(20, 700).y, 536);

  const tall = place(
    20,
    100,
    { width: 224, height: 280 },
    {
      width: 667,
      height: 375,
    },
  );
  assert.deepEqual(
    tall,
    { x: 100, y: 87 },
    "a menu taller than the free area uses the whole canvas",
  );

  assert.equal(
    contextMenuPosition(
      { left: 700, top: 300, width: 72, height: 72 },
      menu,
      { width: 1280, height: 800 },
      { top: 68, bottom: 70, left: 0, right: 400 },
    ).x,
    468,
    "the menu avoids an open panel",
  );
}

console.log(
  "Canvas hit area verification passed (rings follow each vertex; draft edges stop at borders; the menu keeps its item in view)",
);

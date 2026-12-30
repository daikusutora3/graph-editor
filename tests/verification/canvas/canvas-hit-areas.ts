import assert from "node:assert/strict";

import { getCytoscapeElement } from "@/features/graph-editor/adapters/cytoscape/cytoscape-ids";
import {
  edgeLabelHitArea,
  nodeHitAreaSize,
  readNodeHitboxes,
  type EdgeLabelHitbox,
  type NodeHitbox,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { createHitAreaSpacing } from "@/features/graph-editor/adapters/cytoscape/hit-area-spacing";
import { contextMenuPosition } from "@/features/graph-editor/canvas/context-menu-position";
import { edgeDraftSegment } from "@/features/graph-editor/canvas/graph-canvas-edge-draft";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { capsuleGap, capsuleSpine } from "@/tests/fixtures/capsule-gap";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";

const close = (actual: number, expected: number) =>
  Math.abs(actual - expected) < 0.01;

function createRandom(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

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
  // Zoomed out, vertices are closer together than the room around each one.
  const random = createRandom(11);
  for (const [count, span, zoom] of [
    [60, 560, 0.17],
    [30, 900, 0.5],
    [200, 700, 0.17],
  ] as const) {
    const vertices = Array.from({ length: count }, (_, index) => ({
      id: `n${index}`,
      label: "",
      x: random() * span,
      y: random() * span,
      width: 51 * zoom * (index % 7 === 0 ? 4 : 1),
      height: 51 * zoom,
    }));
    const spaced = createHitAreaSpacing().nodes(vertices);
    const bodies = vertices.map(capsuleSpine);
    const targets = spaced.map((node) =>
      capsuleSpine({ ...node, ...nodeHitAreaSize(node, "select") }),
    );
    const nearest = bodies.map(() => Infinity);
    for (const [i, body] of bodies.entries()) {
      for (let j = i + 1; j < bodies.length; j++) {
        const gap = capsuleGap(body, bodies[j]!);
        nearest[i] = Math.min(nearest[i]!, gap);
        nearest[j] = Math.min(nearest[j]!, gap);
        if (gap < 3) continue;
        assert(
          capsuleGap(targets[i]!, targets[j]!) > 0,
          `pressing ${spaced[i]!.id} never reaches the area of ${spaced[j]!.id}`,
        );
      }
    }
    for (const use of ["select", "connect"] as const)
      spaced.forEach((node, index) => {
        const free = nodeHitAreaSize(vertices[index]!, use);
        const area = nodeHitAreaSize(node, use);
        const margin = (area.height - node.height) / 2;
        const wanted = (free.height - node.height) / 2;
        assert(
          close(margin, Math.min(wanted, Math.max(1, nearest[index]! / 3))),
          `${use}: a vertex takes a third of the gap to the nearest one`,
        );
        assert(close(area.width - node.width, area.height - node.height));
      });
  }
}

{
  const label = (
    id: string,
    x: number,
    y: number,
    labelWidth = 12,
  ): EdgeLabelHitbox => ({
    id,
    isLoop: false,
    label: "1",
    sourceLabel: "",
    targetLabel: "",
    sourceX: 0,
    sourceY: 0,
    targetX: 0,
    targetY: 0,
    sourceWidth: 0,
    targetWidth: 0,
    nodeHeight: 0,
    x,
    y,
    labelWidth,
    labelHeight: 16,
    bowPx: 0,
    loopDirectionDeg: 0,
    loopSweepDeg: 0,
  });
  const spacing = createHitAreaSpacing();
  const alone = label("alone", 500, 500);
  const left = label("left", 0, 0);
  const right = label("right", 30, 10);
  const same = label("same", 200, 0);
  const place = label("place", 200, 0);
  const long = label("long", 0, 300, 120);
  const short = label("short", 80, 300);
  const labels = [alone, left, right, same, place, long, short];
  const spaced = spacing.edges(labels);
  const area = (id: string) =>
    edgeLabelHitArea(spaced.find((edge) => edge.id === id)!);

  assert.equal(spaced[0], alone, "a label with enough room stays as it is");
  assert.deepEqual(area("alone"), { width: 44, height: 44 });
  assert(
    close((area("left").width + area("right").width) / 2, 30),
    "the areas of two close labels meet between them",
  );
  assert.deepEqual(
    area("same"),
    { width: 12, height: 16 },
    "labels in the same place keep what is drawn",
  );
  assert(
    close((area("long").width + area("short").width) / 2, 80) &&
      area("long").width >= 120 &&
      area("short").width >= 12,
    "a long label leaves less room to its neighbour than a short one",
  );
  assert.deepEqual(
    edgeLabelHitArea(
      spacing.edges([
        { ...same, labelWidth: 0, labelHeight: 0 },
        { ...place, labelWidth: 0, labelHeight: 0 },
      ])[0]!,
    ),
    { width: 12, height: 12 },
    "an edge without a label can still be focused",
  );

  const crowded = Array.from({ length: 5_000 }, (_, index) =>
    label(String(index), 44, 44, index % 2 ? 12 : 90),
  );
  const neighbour = label("nearby", 110, 44);
  for (const items of [
    [...crowded, neighbour],
    [neighbour, ...crowded],
  ]) {
    const result = spacing.edges(items);
    const near = result.find((item) => item.id === neighbour.id)!;
    assert.equal(
      edgeLabelHitArea(near).width,
      42,
      "even labels at minimum size constrain neighbours across cell boundaries",
    );
    for (const item of result) {
      if (item === near) continue;
      assert.deepEqual(edgeLabelHitArea(item), {
        width: item.labelWidth,
        height: 16,
      });
    }
  }
}

{
  const spacing = createHitAreaSpacing();
  const vertex = (id: string, x: number): NodeHitbox => ({
    id,
    label: "",
    x,
    y: 0,
    width: 51,
    height: 51,
  });
  const [a, b, c, d] = [
    vertex("a", 0),
    vertex("b", 70),
    vertex("c", 400),
    vertex("d", 470),
  ];
  const [narrow, wide] = spacing.nodes([
    { ...a, width: 37.24, height: 24.99 },
    { ...b, width: 58.8, height: 24.99, x: 58.8 },
  ]);
  assert.equal(
    narrow!.gap,
    wide!.gap,
    "fractional widths give identical gaps at both ends",
  );
  const first = spacing.nodes([a, b, c, d]);
  assert(first[0]!.gap === 19 && first[3]!.gap === 19);
  assert.equal(
    spacing.nodes([a, b, c, d])[0],
    first[0],
    "vertices whose surroundings are unchanged keep their object",
  );

  const moved = { ...b, x: 160 };
  const dragged = [a, moved, c, d];
  const during = spacing.nodes(dragged, true);
  assert(
    during[0] === first[0] && during[1] === moved && during[3] === first[3],
    "a drag keeps the areas that it does not move",
  );
  assert.equal(spacing.nodes(dragged, true), during);
  const after = spacing.nodes(dragged);
  assert(
    after[0]!.gap === undefined &&
      after[1]!.gap === undefined &&
      after[2] === first[2] &&
      after[3] === first[3],
    "after the drag, only its surroundings are measured anew",
  );
  assert.equal(spacing.nodes(dragged), after);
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
  "Canvas hit area verification passed (rings follow each vertex; close vertices and labels keep apart; draft edges stop at borders; the menu keeps its item in view)",
);

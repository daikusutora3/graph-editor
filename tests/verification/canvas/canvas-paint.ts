import cytoscape from "cytoscape";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { afterCytoscapeRender } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-render-request";
import { startVisibleTimeout } from "@/features/graph-editor/adapters/browser/visible-timeout";
import { readEdgeLabelHitboxes } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { keepThinLinesWhole } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-thin-lines";
import { createEdgeLabelHitboxSnapshot } from "@/features/graph-editor/adapters/cytoscape/hitbox-reconciliation";
import { applyCytoscapeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import {
  defaultEdgeRoutingMeta,
  type EdgeRoutingMeta,
} from "@/features/graph-editor/core/layout/edge-routing";
import { createEdgeHitboxPath } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import { createVerification } from "../assertions";
import { canvasGraph } from "../../fixtures/canvas-rendering";

const { expect, finish } = createVerification("Canvas paint");

verifySizedLoopGeometry();
verifyThinLines();
verifyVisibleDeadline();
verifyRenderRequestCancellation();

/** Draws with the installed canvas renderer, whose methods the app wraps. */
function verifyThinLines() {
  const { cy, renderer } = createCalculationCanvas(canvasGraph());
  const Canvas = cytoscape("renderer", "canvas") as { prototype: object };
  Object.setPrototypeOf(renderer, Canvas.prototype);
  cy.nodes().style("border-width", 2);
  keepThinLinesWhole(cy);

  const strokedPixels = (method: "drawNode" | "drawEdge", scale: number) => {
    const strokes: number[] = [];
    const noop = () => {};
    const context = {
      lineWidth: 0,
      getTransform: () => ({ a: scale }),
      setLineDash: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      ellipse: noop,
      translate: noop,
      fill: noop,
      stroke() {
        strokes.push(this.lineWidth * scale);
      },
    };
    const element = method === "drawNode" ? cy.nodes() : cy.edges();
    const draw = (
      renderer as unknown as Record<string, (...input: unknown[]) => void>
    )[method]!;
    draw.call(renderer, context, element.first(), undefined, false);
    return strokes.map((pixels) => Number(pixels.toFixed(6)));
  };
  const edgeWidth = cy.edges().first().numericStyle("width");

  expect(
    JSON.stringify(strokedPixels("drawEdge", 2)) ===
      JSON.stringify([edgeWidth * 2]) &&
      JSON.stringify(strokedPixels("drawNode", 2)) === "[4]",
    "lines that are wide enough keep their own width",
  );
  expect(
    JSON.stringify(strokedPixels("drawEdge", 0.1)) === "[1]" &&
      JSON.stringify(strokedPixels("drawNode", 0.1)) === "[1]",
    "edges and vertex outlines are still a whole pixel wide when zoomed out",
  );
  cy.destroy();
}

function verifySizedLoopGeometry() {
  const graph = canvasGraph();
  graph.nodes[0]!.label = "long-label-node-000000";
  graph.edges = [
    { id: "loop", source: "a", target: "a", label: "loop A" },
    { id: "loop2", source: "a", target: "a", label: "loop B" },
    {
      id: "manual",
      source: "b",
      target: "b",
      label: "manual",
      routing: { loopDirectionDeg: 225, loopSweepDeg: 65 },
    },
    graph.edges[2]!,
  ];
  const modelBefore = JSON.stringify(graph);
  const automatic = {
    ...defaultEdgeRoutingMeta,
    loopDirectionDeg: 45,
    loopSweepDeg: 65,
    loopStepSizePx: 110,
  };
  const manual = {
    ...defaultEdgeRoutingMeta,
    loopDirectionDeg: 225,
    loopSweepDeg: 65,
  };
  const routes = new Map<string, EdgeRoutingMeta>([
    ["loop", automatic],
    ["loop2", { ...automatic, loopDirectionDeg: 225 }],
    ["manual", manual],
    ["de", defaultEdgeRoutingMeta],
  ]);
  const { cy } = createCalculationCanvas(graph, routes);
  try {
    cy.getElementById("a").style({ width: 220, shape: "round-rectangle" });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("a")));
    cy.zoom(1.5);
    cy.pan({ x: 100, y: 80 });
    const hitboxes = readEdgeLabelHitboxes(cy, graph);
    for (const id of ["loop", "loop2", "manual"]) {
      const edge = cy.getElementById(id);
      const box = hitboxes.find((item) => item.id === id)!;
      const points = [
        edge.renderedSourceEndpoint(),
        edge.renderedControlPoints()[0]!,
        edge.renderedMidpoint(),
        edge.renderedControlPoints()[1]!,
        edge.renderedTargetEndpoint(),
      ];
      const path = createEdgeHitboxPath(box);
      const coordinates = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(
        path.match(/Q/g)?.length === 2 &&
          points.every(
            (point, index) =>
              Math.abs(coordinates[index * 2]! - point.x) <= 0.0051 &&
              Math.abs(coordinates[index * 2 + 1]! - point.y) <= 0.0051,
          ),
        "loop pointer paths must follow the public renderer points at current zoom and pan",
      );
    }
    const loop = cy.getElementById("loop");
    const source = loop.source().position();
    const midpoint = loop.midpoint();
    const expectedRadius = 1.4 * 110 * Math.cos((65 * Math.PI) / 360);
    expect(
      Math.abs(
        Math.hypot(midpoint.x - source.x, midpoint.y - source.y) -
          expectedRadius,
      ) < 1e-8 &&
        Number.parseFloat(loop.style("control-point-step-size")) === 110 &&
        Number.parseFloat(
          cy.getElementById("manual").style("control-point-step-size"),
        ) === 40 &&
        Number.parseFloat(
          cy.getElementById("de").style("control-point-step-size"),
        ) === 40,
      "only enlarged automatic loops should change the actual bundled renderer radius",
    );
    expect(
      applyCytoscapeRoutingMeta(cy, routes).length === 0,
      "unchanged loop sizes must perform no routing data refresh",
    );
    const refreshed: string[] = [];
    cy.on("style", (event) => refreshed.push(event.target.id()));
    routes.set("loop", { ...automatic, loopStepSizePx: 140 });
    const changed = applyCytoscapeRoutingMeta(cy, routes);
    refreshed.length = 0;
    expect(
      changed.length === 1 &&
        refreshCytoscapeGeometry(changed) === 2 &&
        refreshed.sort().join(",") === "loop,loop2",
      "a loop size change must refresh its loop group and leave remote geometry alone",
    );
    const current = loop.boundingBox();
    expect(
      current.x1 <= loop.midpoint().x &&
        current.x2 >= loop.midpoint().x &&
        current.y1 <= loop.midpoint().y &&
        current.y2 >= loop.midpoint().y,
      "resized loops must retain current bounds around the renderer midpoint",
    );
    const enlarged = readEdgeLabelHitboxes(cy, graph);
    const edgeSnapshot = createEdgeLabelHitboxSnapshot();
    const previousHitboxes = edgeSnapshot.reset(hitboxes);
    expect(
      edgeSnapshot.reset(enlarged) !== previousHitboxes,
      "loop geometry changes must reach memoized pointer overlays",
    );
    routes.set("loop", { ...automatic, loopStepSizePx: undefined });
    cy.getElementById("a").style({ width: 48, shape: "ellipse" });
    refreshCytoscapeGeometry(applyCytoscapeRoutingMeta(cy, routes));
    expect(
      loop.data("loopStepSize") === 40 &&
        Number.parseFloat(loop.style("control-point-step-size")) === 40 &&
        JSON.stringify(graph) === modelBefore,
      "restoring default loop sizes must clear transient enlargement without changing graph data",
    );
  } finally {
    cy.destroy();
  }
}

function verifyVisibleDeadline() {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const listeners = new Set<() => void>();
  const visibility = {
    hidden: true,
    addEventListener: (_type: "visibilitychange", listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: "visibilitychange", listener: () => void) =>
      listeners.delete(listener),
  };
  const clock = {
    now: () => now,
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++nextId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  };
  const advance = (duration: number) => {
    const end = now + duration;
    while (true) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].callback();
    }
    now = end;
  };
  const hidden = (value: boolean) => {
    visibility.hidden = value;
    [...listeners].forEach((listener) => listener());
  };
  let errors = 0;
  startVisibleTimeout(() => errors++, 10_000, visibility, clock);
  advance(60_000);
  expect(
    errors === 0 && timers.size === 0,
    "initial hidden time must not start a display deadline",
  );
  hidden(false);
  advance(4_000);
  hidden(true);
  advance(60_000);
  hidden(false);
  advance(5_999);
  expect(
    errors === 0,
    "hidden time must not consume the remaining visible display time",
  );
  advance(1);
  expect(
    errors === 1 && listeners.size === 0 && timers.size === 0,
    "ten visible seconds must report one error and release the listener/timer",
  );
  const stop = startVisibleTimeout(() => errors++, 10_000, visibility, clock);
  stop();
  advance(60_000);
  expect(
    errors === 1 && listeners.size === 0 && timers.size === 0,
    "a completed or unmounted canvas must cancel its old display deadline",
  );
}

function verifyRenderRequestCancellation() {
  const cy = cytoscape({ headless: true });
  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let request = 1;
  let ready = 0;
  const clock = {
    requestFrame: (callback: FrameRequestCallback) => {
      frames.set(++nextId, callback);
      return nextId;
    },
    cancelFrame: (id: number) => {
      frames.delete(id);
    },
  };
  const runFrames = () => {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback(0);
    }
  };
  try {
    const cancel = afterCytoscapeRender(
      cy,
      () => request === 1,
      () => ready++,
      clock,
    );
    cy.emit("render");
    cancel();
    runFrames();
    expect(
      ready === 0 && frames.size === 0,
      "cleanup must cancel an already scheduled reveal frame",
    );
    afterCytoscapeRender(
      cy,
      () => request === 1,
      () => ready++,
      clock,
    );
    cy.emit("render");
    request = 2;
    runFrames();
    expect(
      ready === 0,
      "an obsolete element request must not mark the current canvas ready",
    );
    afterCytoscapeRender(
      cy,
      () => request === 2,
      () => ready++,
      clock,
    );
    cy.emit("render");
    expect(
      ready === 0,
      "a renderer event must wait for the following frame before exposing hitboxes",
    );
    runFrames();
    expect(ready === 1, "the current painted request must complete once");
  } finally {
    cy.destroy();
  }
}

finish();

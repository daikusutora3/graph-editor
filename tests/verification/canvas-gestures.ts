import assert from "node:assert/strict";

import cytoscape from "cytoscape";

import {
  forwardZoomGestures,
  isExtraFinger,
} from "../../features/graph-editor/canvas/graph-canvas-zoom-gestures";
import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import { createCalculationCanvas } from "../fixtures/calculation-canvas";

type Handler = (event: Event) => void;
type Finger = { clientX: number; clientY: number };

const none = () => [null, null, null, null, null, null];

/**
 * Runs Cytoscape's own input handlers on stand-ins for its page elements, so an
 * update that reads anything we do not hand over fails here.
 */
function fixture() {
  const { cy, renderer } = createCalculationCanvas({
    ...createEmptyGraphModel(),
    nodes: [
      { id: "a", label: "A", order: 0, x: 100, y: 100 },
      { id: "b", label: "B", order: 1, x: 500, y: 300 },
    ],
  });
  const container = { parentNode: null, getRootNode: () => null };
  const page = {};
  const handlers = new Map<unknown, Map<string, Handler[]>>();
  const run = (target: unknown, event: Event) =>
    handlers
      .get(target)
      ?.get(event.type)
      ?.forEach((handle) => handle(event));
  const canvas = Object.assign(new EventTarget(), { parentNode: container });
  canvas.dispatchEvent = (event) => {
    Object.defineProperty(event, "target", { value: canvas });
    run(container, event);
    run(page, event);
    return !event.defaultPrevented;
  };

  Object.assign(cy, { window: () => page });
  Object.assign(renderer, {
    container,
    bindings: [],
    data: {},
    dragData: {},
    hoverData: {},
    selection: [undefined, undefined, undefined, undefined, 0],
    touchData: {
      start: null,
      capture: false,
      singleTouchMoved: true,
      startPosition: none(),
      now: none(),
      earlier: none(),
    },
    touchTapThreshold2: 64,
    wheelSensitivity: 1,
    findContainerClientCoords: () => [0, 0, 800, 600, 1],
    redraw() {},
    redrawHint() {},
    registerBinding(target: unknown, type: string, handle: Handler) {
      const types = handlers.get(target) ?? new Map<string, Handler[]>();
      handlers.set(target, types);
      types.set(type, [...(types.get(type) ?? []), handle]);
    },
  });
  const Base = cytoscape("renderer", "base") as unknown as {
    prototype: { load: () => void };
  };
  Base.prototype.load.call(renderer);

  const layer = new EventTarget();
  const stop = forwardZoomGestures(layer, () => canvas);
  /** An event on a hit area: through its layer, then up to the window. */
  const send = (type: string, fields: object) => {
    const event = Object.assign(new Event(type, { cancelable: true }), fields);
    layer.dispatchEvent(event);
    run(page, event);
    return event;
  };
  /** A finger beside every hit area, straight on the canvas. */
  const touchCanvas = (touches: Finger[]) =>
    canvas.dispatchEvent(
      Object.assign(new Event("touchstart", { cancelable: true }), { touches }),
    );
  return { cy, send, stop, touchCanvas };
}

Object.assign(globalThis, { document: { activeElement: null } });

{
  const { cy, send, stop } = fixture();
  const at = { clientX: 100, clientY: 100, deltaMode: 0 };
  const under = () => ({
    x: (at.clientX - cy.pan().x) / cy.zoom(),
    y: (at.clientY - cy.pan().y) / cy.zoom(),
  });
  const before = under();
  const wheel = send("wheel", { ...at, deltaY: 5 });
  const zoom = cy.zoom();
  assert(zoom < 1, "scrolling on a vertex zooms out");
  assert(wheel.defaultPrevented, "the page itself neither zooms nor scrolls");
  const after = under();
  assert(
    Math.hypot(after.x - before.x, after.y - before.y) < 0.01,
    "the vertex stays under the pointer",
  );

  const held = send("wheel", { ...at, deltaY: 5, buttons: 1 });
  assert.equal(cy.zoom(), zoom, "a vertex being dragged does not zoom");
  assert(held.defaultPrevented);

  send("gesturestart", at);
  send("gesturechange", { ...at, scale: 1.5 });
  assert.equal(cy.zoom(), zoom * 1.5, "Safari's trackpad pinch zooms too");

  stop();
  send("wheel", { ...at, deltaY: 5 });
  assert.equal(cy.zoom(), zoom * 1.5);
  cy.destroy();
}

{
  const { cy, send, touchCanvas } = fixture();
  const onA: Finger = { clientX: 100, clientY: 100 };
  const onB: Finger = { clientX: 500, clientY: 300 };
  const apart: Finger = { clientX: 700, clientY: 400 };

  // On the rim of the hit area, where Cytoscape itself sees empty canvas.
  send("touchstart", { touches: [{ ...onA, clientX: 135 }] });
  send("touchmove", { touches: [apart] });
  assert.equal(cy.zoom(), 1);
  assert.deepEqual({ ...cy.pan() }, { x: 0, y: 0 }, "one finger moves no view");

  send("touchstart", { touches: [onA, onB] });
  send("touchmove", { touches: [onA, apart] });
  const zoom = cy.zoom();
  assert(
    Math.abs(zoom - 1.5) < 0.01,
    `two fingers on two vertices zoom by their distance, not ${zoom}`,
  );
  send("touchend", { touches: [onA] });
  send("touchend", { touches: [] });
  assert.equal(cy.zoom(), zoom);

  send("touchstart", { touches: [apart] });
  send("touchmove", { touches: [onA] });
  assert.equal(cy.zoom(), zoom, "the next finger is on its own again");

  touchCanvas([apart]);
  send("touchstart", { touches: [apart, onA] });
  send("touchmove", { touches: [apart, onA] });
  assert.equal(
    cy.zoom(),
    zoom,
    "a finger that joins on a vertex zooms nothing",
  );
  send("touchmove", { touches: [onB, onA] });
  assert(cy.zoom() < zoom, "from there both zoom");
  cy.destroy();
}

assert(isExtraFinger({ isPrimary: false, pointerType: "touch" }));
assert(!isExtraFinger({ isPrimary: true, pointerType: "touch" }));
assert(!isExtraFinger({ isPrimary: true, pointerType: "mouse" }));

console.log(
  "Canvas gesture verification passed (scrolling and pinching zoom on vertices and edges)",
);

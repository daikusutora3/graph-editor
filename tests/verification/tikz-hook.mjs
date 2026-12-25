import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as Jotai from "jotai";
import * as React from "react";

import { computeEdgeRouting } from "../../features/graph-editor/core/layout/edge-routing";
import { openTikzAtom } from "../../features/graph-editor/shell/state/editor-actions";
import { editorViewAtom } from "../../features/graph-editor/shell/state/editor-atoms";
import { graphAtom } from "../../features/graph-editor/shell/state/graph-atoms";
import { undoAtom } from "../../features/graph-editor/shell/state/history-atoms";
import {
  tikzTextAtom,
  typeTikzAtom,
} from "../../features/graph-editor/shell/state/tikz-atoms";

let store = Jotai.createStore();
/** What the hook remembers between two renders, in the order of its calls. */
let slots = [];
let cursor = 0;
let effects = [];

const nextSlot = (create) => {
  slots[cursor] ??= create();
  cursor += 1;
  return slots[cursor - 1];
};
mock.module("react", () => ({
  ...React,
  useState: (initial) => {
    const slot = nextSlot(() => ({
      value: typeof initial === "function" ? initial() : initial,
    }));
    return [slot.value, (value) => (slot.value = value)];
  },
  useRef: (current) => nextSlot(() => ({ current })),
  useEffect: (run, deps) => {
    const slot = nextSlot(() => ({ deps: null, stop: undefined }));
    if (deps.every((dep, index) => Object.is(dep, slot.deps?.[index]))) return;
    slot.deps = deps;
    effects.push(() => {
      slot.stop?.();
      slot.stop = run();
    });
  },
}));
mock.module("jotai", () => ({
  ...Jotai,
  useAtomValue: (atom) => store.get(atom),
  useSetAtom: (atom) =>
    nextSlot(
      () =>
        (...values) =>
          store.set(atom, ...values),
    ),
}));

const route = (graph) => computeEdgeRouting(graph, { mode: "simple" });
let routed = null;
const canvas = {
  adoptRoutes: () => {},
  isGraphInView: () => true,
  requestFit: () => {},
  routeGraph: async (graph) => route(graph),
};
mock.module("../../features/graph-editor/canvas/GraphCanvasProvider", () => ({
  // Like the canvas, it hands out the same object until the graph changes.
  useRoutedGraph: (enabled) => {
    const graph = store.get(graphAtom);
    if (routed?.graph !== graph) routed = { graph, routes: route(graph) };
    return enabled ? routed : null;
  },
  useGraphCanvasApi: () => canvas,
}));
Object.defineProperty(globalThis, "window", {
  value: {
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    setTimeout: (run) => setTimeout(run, 0),
    clearTimeout,
  },
});
Object.defineProperty(globalThis, "document", {
  value: { addEventListener() {} },
});

const { useTikzSession: renderHook } =
  await import("../../features/graph-editor/workflows/tikz/use-tikz-session");

/** Renders until nothing has changed for a while. */
async function settle() {
  let quiet = 0;
  for (let round = 0; quiet < 10; round += 1) {
    assert(round < 500, "the hook comes to rest");
    cursor = 0;
    renderHook();
    const pending = effects;
    effects = [];
    pending.forEach((run) => run());
    quiet = pending.length > 0 ? 0 : quiet + 1;
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
const labels = () =>
  store
    .get(graphAtom)
    .nodes.map((node) => node.label)
    .join();
const picture = (...names) =>
  [
    "\\begin{tikzpicture}",
    ...names.map(
      (name, x) => `  \\node[draw] (${name}) at (${x},0) {${name}};`,
    ),
    "\\end{tikzpicture}",
    "",
  ].join("\n");

async function verifyView(view) {
  store = Jotai.createStore();
  slots = [];
  routed = null;
  store.set(editorViewAtom, "tikz");
  await settle();
  const base = store.get(tikzTextAtom);
  assert(base.includes("\\begin{tikzpicture}"), `${view}: the text shows`);
  store.set(typeTikzAtom, picture("a", "b"), base);
  await settle();
  assert.equal(labels(), "a,b", `${view}: typed text reaches the graph`);

  store.set(editorViewAtom, view);
  await settle();
  const opened = picture("p", "q", "r");
  store.set(openTikzAtom, opened);
  await settle();
  assert.equal(labels(), "p,q,r", `${view}: an opened text becomes the graph`);
  assert.equal(
    store.get(tikzTextAtom),
    opened,
    `${view}: an opened text stays as it is`,
  );
  store.set(undoAtom);
  await settle();
  assert.equal(labels(), "a,b", `${view}: undo brings the old graph back`);
  store.set(editorViewAtom, "tikz");
  await settle();
  assert.equal(
    store.get(tikzTextAtom),
    picture("a", "b"),
    `${view}: undo brings the old text back`,
  );
}

await verifyView("tikz");
await verifyView("visual");

console.log("TikZ hook: typed and opened texts reach the graph in both views");

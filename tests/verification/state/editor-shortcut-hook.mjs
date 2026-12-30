import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as Jotai from "jotai";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";

const harness = installHookHarness();
const store = Jotai.createStore();
const canvas = { editSelection: mock(() => true) };
mock.module("jotai", () => ({ ...Jotai, useStore: () => store }));
mock.module("@/features/graph-editor/canvas/GraphCanvasProvider", () => ({
  useGraphCanvasApi: () => canvas,
}));
const { useGraphEditorShortcuts } =
  await import("@/features/graph-editor/workflows/editing/graph-editor-hooks");
const { editorPanelAtom, editorViewAtom } =
  await import("@/features/graph-editor/shell/state/editor-atoms");

globalThis.HTMLElement = class extends EventTarget {};
globalThis.window = new EventTarget();
function press(key) {
  const event = new Event("keydown", { cancelable: true });
  window.dispatchEvent(Object.assign(event, { key }));
  return event.defaultPrevented;
}

const hook = harness(useGraphEditorShortcuts);
hook.render();
// Both presses may arrive before another render.
assert.ok(press("l"));
assert.equal(store.get(editorPanelAtom), "layouts");
assert.ok(press("l"));
assert.equal(store.get(editorPanelAtom), null);
store.set(editorPanelAtom, "settings");
assert.equal(press("Enter"), false);
assert.equal(canvas.editSelection.mock.calls.length, 0);
press("Escape");
assert.equal(store.get(editorPanelAtom), null);
assert.ok(press("Enter"));
assert.equal(canvas.editSelection.mock.calls.length, 1);
hook.replayEffects();
assert.ok(press("t"));
assert.equal(store.get(editorViewAtom), "tikz");
hook.unmount();
assert.equal(press("t"), false);
assert.equal(store.get(editorViewAtom), "tikz");
console.log("Editor shortcut hook verified.");

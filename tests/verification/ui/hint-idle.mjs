import assert from "node:assert/strict";
import { mock } from "bun:test";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";
import { createStore } from "jotai/vanilla";
import * as Jotai from "jotai";

const feature = (path) =>
  new URL(`../../../features/graph-editor/${path}`, import.meta.url).pathname;
const store = createStore();
const harness = installHookHarness();
mock.module("jotai", () => ({
  ...Jotai,
  useAtomValue: (atom) => store.get(atom),
}));
mock.module(feature("i18n/I18nProvider.tsx"), () => ({
  useI18n: () => ({
    messages: {
      chrome: {
        selectHint: "select a node",
        nodeHintEmpty: "add a node",
        nodeHintConnect: "switch to edge",
        edgeHintEmpty: "add nodes first",
        edgeHintStart: "choose the source",
        edgeHintTarget: (label, cancelKey) =>
          `connect ${label}${cancelKey ? ` (${cancelKey})` : ""}`,
      },
    },
  }),
}));
const listeners = new Map();
const timers = new Map();
const stored = new Map();
let now = 0;
let timerId = 0;
let timerCreations = 0;
let timerCancellations = 0;
Object.assign(globalThis, {
  performance: { now: () => now },
  window: {
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
    setTimeout: (callback, delay) => {
      timerCreations++;
      const id = ++timerId;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: (id) => {
      timerCancellations++;
      timers.delete(id);
    },
    addEventListener: (name, listener) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(listener);
    },
    removeEventListener: (name, listener) =>
      listeners.get(name)?.delete(listener),
  },
});

const { CanvasHint } = await import(feature("ui/chrome/CanvasHint.tsx"));
const { edgeDraftAtom, editorModeAtom, selectionAtom } = await import(
  feature("shell/state/editor-atoms.ts")
);
const { graphAtom, syncExternalGraphAtom } = await import(
  feature("shell/state/graph-atoms.ts")
);

store.set(syncExternalGraphAtom, {
  ...store.get(graphAtom),
  nodes: [{ id: "a", label: "A", order: 0, x: 0, y: 0 }],
});
store.set(editorModeAtom, "select");

function dispatch(name) {
  for (const listener of listeners.get(name) ?? []) listener();
}
function activityListeners() {
  return ["pointerdown", "pointermove", "keydown", "wheel"].reduce(
    (count, name) => count + (listeners.get(name)?.size ?? 0),
    0,
  );
}
function advance(target) {
  while (true) {
    const next = [...timers]
      .filter(([, timer]) => timer.at <= target)
      .sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    const [id, timer] = next;
    now = timer.at;
    timers.delete(id);
    timer.callback();
  }
  now = target;
}

let visible = false;
const hint = harness(() => CanvasHint({ mobile: false, visible }));
hint.renderUntilSettled();
console.log(
  `Hidden hint observer: ${activityListeners()} activity listeners, ${timers.size} timers`,
);
assert.equal(
  activityListeners(),
  0,
  "Hidden panels do not monitor user activity",
);
assert.equal(timers.size, 0);
visible = true;
assert.equal(
  hint.renderUntilSettled(),
  null,
  "A newly available hint waits for inactivity",
);
assert.equal(activityListeners(), 4);
assert.equal(timers.size, 1);
const baseline = { timerCreations, timerCancellations };
now = 1000;
for (let index = 0; index < 10000; index++)
  dispatch(index % 2 ? "pointermove" : "wheel");
hint.renderUntilSettled();
console.log(
  `10,000 activity events: ${timerCreations - baseline.timerCreations} timer creations, ${timerCancellations - baseline.timerCancellations} cancellations`,
);
assert.equal(
  timerCreations,
  baseline.timerCreations,
  "Activity updates one deadline without allocating event-sized timer work",
);
assert.equal(timerCancellations, baseline.timerCancellations);
advance(2499);
assert.equal(hint.renderUntilSettled(), null);
advance(2500);
assert.equal(
  hint.renderUntilSettled(),
  null,
  "The first timeout must honor the most recent activity",
);
assert.equal(
  timers.size,
  1,
  "Continued activity keeps exactly one pending timeout",
);
advance(3499);
assert.equal(hint.renderUntilSettled(), null);
advance(3500);
assert.equal(
  hint.renderUntilSettled()?.props.text,
  "select a node",
  "The hint appears after a full idle interval",
);
assert.equal(timers.size, 0);
dispatch("keydown");
assert.equal(
  hint.renderUntilSettled(),
  null,
  "Interaction hides an already visible hint immediately",
);
assert.equal(timers.size, 1);
hint.replayEffects();
hint.renderUntilSettled();
assert.equal(
  activityListeners(),
  4,
  "Strict Mode effect replay cannot duplicate activity listeners",
);
assert.equal(timers.size, 1);
visible = false;
assert.equal(hint.renderUntilSettled(), null);
assert.equal(activityListeners(), 0);
assert.equal(timers.size, 0);
advance(9000);
visible = true;
assert.equal(
  hint.renderUntilSettled(),
  null,
  "Reopening restarts the idle interval instead of showing a stale hint",
);
store.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
hint.renderUntilSettled();
assert.equal(stored.get("graph-editor-hint-learned:select"), "1");
assert.equal(
  activityListeners(),
  0,
  "Completing the hinted action removes activity observation",
);
assert.equal(timers.size, 0);
store.set(selectionAtom, { nodeIds: [], edgeIds: [] });
hint.renderUntilSettled();
assert.equal(activityListeners(), 0, "A learned hint remains dormant");
hint.unmount();
assert.equal(activityListeners(), 0);
assert.equal(timers.size, 0);
advance(20000);
assert.equal(hint.lateUpdates, 0);
assert.equal(
  [...listeners.values()].reduce((count, entries) => count + entries.size, 0),
  0,
);

const nodeA = { id: "a", label: "A", order: 0, x: 0, y: 0 };
const setNodes = (nodes) =>
  store.set(syncExternalGraphAtom, { ...store.get(graphAtom), nodes });
let cancelKey;
const start = harness(() =>
  CanvasHint({ cancelKey, mobile: true, visible: true }),
);
const hintText = () => start.renderUntilSettled()?.props.text;
setNodes([]);
store.set(editorModeAtom, "node");
assert.equal(
  hintText(),
  "add a node",
  "A blank canvas says what to do without waiting for inactivity",
);
assert.equal(activityListeners(), 0);
setNodes([nodeA]);
assert.equal(hintText(), undefined, "Later steps still wait for inactivity");
assert.equal(activityListeners(), 4);
setNodes([]);
assert.equal(hintText(), undefined, "Placing one node is enough to learn it");
store.set(editorModeAtom, "edge");
for (const attempt of ["first", "second"]) {
  assert.equal(
    hintText(),
    "add nodes first",
    `Edge mode explains a blank canvas every time (${attempt})`,
  );
  setNodes([nodeA]);
  assert.equal(hintText(), undefined);
  if (attempt === "first") setNodes([]);
}
advance(now + 2500);
assert.equal(hintText(), "choose the source");
store.set(edgeDraftAtom, "a");
hintText();
advance(now + 2500);
assert.equal(hintText(), "connect A", "Touch hints name no key");
cancelKey = "Esc";
assert.equal(hintText(), "connect A (Esc)");
start.unmount();
assert.equal(activityListeners(), 0);

console.log(
  "Hint lifecycle passed (activity deadline, learned/hidden dormancy, blank canvas and cleanup)",
);

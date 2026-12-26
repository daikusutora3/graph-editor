import assert from "node:assert/strict";
import { observeReadingPosition } from "@/features/content/shared/reading-position";

const article = {};
const listeners = new Map();
const frames = new Map();
const headings = new Map();
let margin = 84;
let frame = 0;
let reads = 0;
let current;
let resized;
let disconnected = false;
Object.assign(globalThis, {
  document: {
    documentElement: { scrollHeight: 5800 },
    getElementById: (id) => headings.get(id) ?? null,
  },
  window: {
    location: { hash: "" },
    innerHeight: 900,
    scrollY: 0,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: (name, callback) => {
      assert.equal(listeners.get(name), callback);
      listeners.delete(name);
    },
  },
  getComputedStyle: () => ({ scrollMarginTop: `${margin}px` }),
  requestAnimationFrame(callback) {
    frame++;
    frames.set(frame, callback);
    return frame;
  },
  cancelAnimationFrame: (id) => frames.delete(id),
  ResizeObserver: class {
    constructor(callback) {
      resized = callback;
    }
    observe(target) {
      assert.equal(target, article);
    }
    disconnect() {
      disconnected = true;
    }
  },
});

const links = Array.from({ length: 51 }, (_, i) => {
  headings.set(String(i), {
    closest: () => article,
    getBoundingClientRect() {
      reads++;
      return { top: 200 + 100 * i - window.scrollY };
    },
  });
  return { href: `#${i}` };
});
function flush() {
  assert.equal(frames.size, 1);
  for (const fn of frames.values()) fn();
  frames.clear();
}
const cleanup = observeReadingPosition(
  [...links, { href: "#missing" }],
  (href) => {
    current = href;
  },
);
assert.equal(current, undefined);
reads = 0;
window.scrollY = 4100;
listeners.get("scroll")();
listeners.get("scroll")();
flush();
assert.equal(current, "#39");
assert(
  reads <= 6,
  "one frame skips measuring headings outside the search range",
);

margin = 120;
listeners.get("resize")();
flush();
assert.equal(
  current,
  "#40",
  "the mobile contents row is included in the active threshold",
);

window.scrollY = 4900;
listeners.get("scroll")();
flush();
assert.equal(current, "#50", "natural scrolling marks the final heading");
window.location.hash = "#49";
listeners.get("hashchange")();
flush();
assert.equal(
  current,
  "#49",
  "a visible penultimate heading can be reached without additional scrolling",
);
window.location.hash = "#50";
listeners.get("hashchange")();
flush();
assert.equal(current, "#50");
window.location.hash = "#16";
resized();
flush();
assert.equal(
  current,
  "#50",
  "an earlier offscreen hash cannot override the last heading",
);
window.scrollY = 30;
listeners.get("scroll")();
cleanup();
assert.equal(frames.size, 0);
assert.equal(listeners.size, 0);
assert(disconnected);
console.log(
  "Reading position passed (sticky offset, deep links, resize, scroll batching and cleanup)",
);

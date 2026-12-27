import assert from "node:assert/strict";
import { plugin } from "bun";
import { createStore } from "jotai/vanilla";
import {
  installStorageEnvironment,
  memoryStorage,
} from "@/tests/fixtures/storage-environment";

let loads = 0;
let parserLoads = 0;
plugin({
  name: "verify-tikz-loading",
  setup(build) {
    build.onLoad({ filter: /\/tikz-editing\.ts$/ }, () => {
      if (++loads === 1) throw new Error("Simulated module load failure");
    });
    build.onLoad({ filter: /\/tikz-parse\.ts$/ }, () => {
      parserLoads++;
    });
  },
});

const {
  syncTikzAtom,
  tikzHasTextAtom,
  tikzLoadFailedAtom,
  tikzRetryAtom,
  tikzSessionAtom,
  tikzTextAtom,
} = await import("@/features/graph-editor/shell/state/tikz-atoms");
const { commitGraphAtom, graphAtom } =
  await import("@/features/graph-editor/shell/state/graph-atoms");
const text = "\\begin{tikzpicture}\n% kept\n\\end{tikzpicture}\n";
const draft = text.replace("% kept", "\\node (a) at (0,0) {");
const record = JSON.stringify({
  text,
  draft,
  view: { x: 0, y: 0, pxPerCm: 48 },
  nodeIds: [],
  edgeIds: [],
  generated: false,
});
const localStorage = memoryStorage(new Map([["graph-editor-tikz", record]]));
let reads = 0;
const read = localStorage.getItem;
localStorage.getItem = (key) => {
  if (key === "graph-editor-tikz") reads++;
  return read(key);
};
const { restore } = installStorageEnvironment({ localStorage }, null);
try {
  const store = createStore();
  const sync = (controller = new AbortController()) =>
    store.set(
      syncTikzAtom,
      { graph: store.get(graphAtom), routes: new Map() },
      controller.signal,
    );

  assert.equal(store.get(tikzHasTextAtom), true);
  assert.equal(
    loads + parserLoads,
    0,
    "checking for stored text does not load the editor or parser",
  );
  const stopped = new AbortController();
  stopped.abort();
  await sync(stopped);
  assert.equal(loads, 0);

  await sync();
  assert.equal(store.get(tikzLoadFailedAtom), true);
  assert.equal(store.get(tikzSessionAtom), null);
  assert.equal(localStorage.getItem("graph-editor-tikz"), record);
  store.set(tikzRetryAtom);
  assert.equal(store.get(tikzLoadFailedAtom), false);

  const original = store.get(graphAtom);
  const stale = sync();
  store.set(commitGraphAtom, {
    ...original,
    nodes: [{ id: "new", label: "n", order: 0, x: 0, y: 0 }],
  });
  await stale;
  assert.equal(
    store.get(tikzSessionAtom),
    null,
    "a late load cannot replace a newer graph",
  );
  assert.equal(store.get(tikzHasTextAtom), true);
  store.set(commitGraphAtom, original);

  const controller = new AbortController();
  const pending = sync(controller);
  controller.abort();
  await pending;
  assert.equal(
    store.get(tikzSessionAtom),
    null,
    "a cancelled request leaves the stored draft intact",
  );
  const previousReads = reads;
  await Promise.all([sync(), sync()]);
  assert.equal(
    reads - previousReads,
    1,
    "concurrent restores read the saved record only once",
  );
  assert.equal(
    store.get(tikzTextAtom),
    draft,
    "concurrent initial syncs retain the exact draft",
  );
  assert.ok(store.get(tikzSessionAtom).draft.problems.length);
  assert.equal(localStorage.getItem("graph-editor-tikz"), record);
  assert.equal(loads, 2, "the first successful import is reused");
  assert.equal(parserLoads, 1);
} finally {
  restore();
}

console.log(
  "TikZ lazy loading, retry, cancellation and concurrent draft restoration passed",
);

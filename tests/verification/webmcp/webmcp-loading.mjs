import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { plugin } from "bun";
import { mock } from "bun:test";
import * as Jotai from "jotai";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";

const harness = installHookHarness();
const store = Jotai.createStore();
const requestFit = () => {};
mock.module("jotai", () => ({ ...Jotai, useStore: () => store }));
mock.module("@/features/graph-editor/canvas/GraphCanvasProvider", () => ({
  useGraphCanvasApi: () => ({ requestFit }),
}));
let loads = 0;
const loadedFormats = [];
plugin({
  name: "detect-webmcp-import",
  setup(build) {
    build.onLoad({ filter: /\/graph-webmcp\.ts$/ }, () => {
      loads++;
    });
    build.onLoad(
      { filter: /\/(import-graph|export-graph|tikz-parse)\.ts$/ },
      ({ path }) => {
        loadedFormats.push(path.split("/").at(-1));
      },
    );
  },
});
const { useGraphWebMcp } =
  await import("@/features/graph-editor/webmcp/use-graph-webmcp");
const registrations = [];
const modelContext = {
  async registerTool(tool, { signal }) {
    registrations.push({ name: tool.name, signal, tool });
  },
};
globalThis.document = {};
let ready = true;
const hook = harness(() => useGraphWebMcp(ready));
hook.render();
document.modelContext = modelContext;
ready = false;
hook.render();
await setImmediate();
assert.equal(loads, 0, "unsupported and unready editors skip the tool module");

ready = true;
hook.render();
hook.unmount();
await setImmediate();
assert.ok(loads > 0, "a ready, supported editor starts loading the tools");
await import("@/features/graph-editor/webmcp/graph-webmcp");
await setImmediate();
assert.equal(registrations.length, 0, "late imports cannot start a session");

const mounted = harness(() => useGraphWebMcp(ready));
mounted.render();
mounted.replayEffects();
await setImmediate();
const names = registrations.map(({ name }) => name);
assert.ok(names.includes("get_graph_summary"));
assert.ok(names.includes("replace_graph"));
assert.equal(new Set(names).size, names.length, "each tool registers once");
assert.ok(registrations.every(({ signal }) => !signal.aborted));
const { graphAtom, commitGraphAtom } =
  await import("@/features/graph-editor/shell/state/graph-atoms");
const get = registrations.find(({ name }) => name === "get_graph").tool;
const replace = registrations.find(({ name }) => name === "replace_graph").tool;
const { revision } = await get.execute({});
assert.deepEqual(
  loadedFormats,
  [],
  "registration and JSON reads skip format modules",
);
const graph = store.get(graphAtom);
const next = {
  ...graph,
  nodes: [{ id: "x", label: "x", order: 0, x: 0, y: 0 }],
};
const args = { input: "a b", format: "edge-pairs", expectedRevision: revision };
const reading = get.execute({ format: "edge-list" });
const pending = replace.execute(args);
store.set(commitGraphAtom, next);
assert.equal((await pending).code, "stale-revision");
assert.equal(
  (await reading).revision,
  revision,
  "delayed exports use the original graph revision",
);
assert.equal(
  store.get(graphAtom),
  next,
  "a late import cannot overwrite a newer edit",
);
assert.ok(
  loadedFormats.includes("import-graph.ts") &&
    loadedFormats.includes("export-graph.ts"),
);
const cancelled = replace.execute({
  ...args,
  expectedRevision: (await get.execute({})).revision,
});
mounted.unmount();
assert.equal((await cancelled).code, "cancelled");
assert.equal(store.get(graphAtom), next);
assert.ok(registrations.every(({ signal }) => signal.aborted));
console.log("WebMCP loading and session lifecycle passed");

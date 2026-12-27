import assert from "node:assert/strict";
import webMcpToolNames from "@/tests/fixtures/webmcp-tools.json";
import { createStore } from "jotai/vanilla";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import { registerGraphWebMcp } from "@/features/graph-editor/webmcp/graph-webmcp";
import { baseGraph } from "@/tests/fixtures/webmcp-graphs";
import { createWebMcpSession } from "@/tests/fixtures/webmcp-session";

let fits = 0;
const {
  store,
  tools: registered,
  context,
  dispose,
  call,
  read,
  getTool,
} = await createWebMcpSession(undefined, () => fits++);
assert.deepEqual([...registered.keys()].sort(), webMcpToolNames);
const get = getTool("get_graph");
const replace = getTool("replace_graph");
const summary = getTool("get_graph_summary");
const deleteElements = getTool("delete_graph_elements");
const history = getTool("edit_history");
const selectElements = getTool("select_graph_elements");

assert.equal(get.annotations.readOnlyHint, true);
assert.equal(get.annotations.untrustedContentHint, true);
assert.equal(replace.annotations.readOnlyHint, false);
assert.equal(deleteElements.annotations.consequentialHint, true);
assert.equal(
  selectElements.description.includes("Saving is asynchronous"),
  false,
);

const before = await read();
assert.equal(before.ok, true);
assert.equal(typeof before.revision, "string");
await Promise.all(
  [...registered.values()].map(async (tool) => {
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
    const result = await call(tool.name, { constructor: "unknown" });
    assert.equal(result.code, "invalid-input", tool.name);
  }),
);

const inherited = {
  __proto__: { expectedRevision: before.revision },
  action: "undo",
};
assert.equal((await call("edit_history", inherited)).code, "invalid-input");
const emptyHistory = (await summary.execute({})) as {
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
  };
};
assert.deepEqual(emptyHistory.history, {
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
});
const emptyResults = await Promise.all(
  (["undo", "redo"] as const).map((action) =>
    history.execute({ action, expectedRevision: before.revision }),
  ),
);
assert(
  emptyResults.every(
    (result) => (result as { code: string }).code === "history-unavailable",
  ),
);
const input = serializeGraphModel(baseGraph);
const args = { input, format: "json", expectedRevision: before.revision };
const applied = (await replace.execute(args)) as {
  ok: boolean;
  revision: string;
};
assert.equal(applied.ok, true);
assert.equal(fits, 1);
assert.deepEqual(store.get(graphAtom), baseGraph);
assert.notEqual(applied.revision, before.revision);
const appliedHistory = (await summary.execute({})) as {
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
  };
};
assert.deepEqual(appliedHistory.history, {
  canUndo: true,
  canRedo: false,
  undoLabel: "Replace graph",
  redoLabel: null,
});
assert.equal(
  (
    (await history.execute({
      action: "undo",
      expectedRevision: before.revision,
    })) as { code: string }
  ).code,
  "stale-revision",
);
assert.deepEqual(store.get(graphAtom), baseGraph);

const stale = (await replace.execute(args)) as { ok: boolean; code: string };
assert.equal(stale.ok, false);
assert.equal(stale.code, "stale-revision");
assert.deepEqual(store.get(graphAtom), baseGraph);
const invalid = (await replace.execute({
  ...args,
  expectedRevision: applied.revision,
  input: "not json",
})) as { ok: boolean };
assert.equal(invalid.ok, false);
assert.deepEqual(store.get(graphAtom), baseGraph);
const partial = (await replace.execute({
  input: "3 2\n0 1\ninvalid",
  format: "contest-edge-list",
  expectedRevision: applied.revision,
})) as { ok: boolean };
assert.equal(partial.ok, false);
assert.deepEqual(store.get(graphAtom), baseGraph);
const unknown = (await replace.execute({
  ...args,
  expectedRevision: applied.revision,
  extra: true,
})) as { ok: boolean };
assert.equal(unknown.ok, false);

const historyUndo = (await history.execute({
  action: "undo",
  expectedRevision: applied.revision,
})) as { ok: boolean; revision: string };
assert.equal(historyUndo.ok, true);
const afterUndo = await read();
assert.equal(historyUndo.revision, afterUndo.revision);
const afterUndoHistory = (await summary.execute({})) as {
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
  };
};
assert.deepEqual(afterUndoHistory.history, {
  canUndo: false,
  canRedo: true,
  undoLabel: null,
  redoLabel: "Replace graph",
});
assert.notEqual(
  afterUndo.revision,
  before.revision,
  "undo must not reuse an earlier revision",
);
assert.notEqual(afterUndo.revision, applied.revision);
assert.deepEqual(store.get(graphAtom), createEmptyGraphModel());
const historyRedo = (await history.execute({
  action: "redo",
  expectedRevision: afterUndo.revision,
})) as { ok: boolean; revision: string };
assert.equal(historyRedo.ok, true);
const afterRedo = await read();
assert.equal(historyRedo.revision, afterRedo.revision);
assert.notEqual(
  afterRedo.revision,
  applied.revision,
  "redo must not reuse an earlier revision",
);
assert.deepEqual(store.get(graphAtom), baseGraph);
const staleAfterRedo = (await replace.execute({
  ...args,
  expectedRevision: applied.revision,
})) as { ok: boolean; code: string };
assert.equal(staleAfterRedo.code, "stale-revision");

const json = JSON.parse(afterRedo.graph);
assert.deepEqual(json, baseGraph);
const badFormat = (await get.execute({ format: "unsupported" })) as {
  ok: boolean;
};
assert.equal(badFormat.ok, false);

dispose();
assert.equal(registered.size, 0);
const disposeBeforeRegistration = registerGraphWebMcp(context, store, () => {});
disposeBeforeRegistration();
await Promise.resolve();
assert.equal(registered.size, 0, "unmount before registration leaves no tools");

const otherStore = createStore();
const disposeWithFailedFit = registerGraphWebMcp(context, otherStore, () => {
  throw new Error("viewport unavailable");
});
await Promise.resolve();
const readOther = (await registered.get("get_graph")!.execute({})) as {
  revision: string;
};
const fitFailure = (await registered.get("replace_graph")!.execute({
  ...args,
  expectedRevision: readOther.revision,
})) as { ok: boolean; fitRequested: boolean };
assert.equal(
  fitFailure.ok,
  true,
  "a viewport failure must not report a failed edit",
);
assert.equal(fitFailure.fitRequested, false);
assert.deepEqual(otherStore.get(graphAtom), baseGraph);
disposeWithFailedFit();
assert.equal(registered.size, 0);

console.log("WebMCP graph exchange verification passed");

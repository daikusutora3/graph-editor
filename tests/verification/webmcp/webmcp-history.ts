import assert from "node:assert/strict";
import { updateNodeCommand } from "@/features/graph-editor/core/graph/graph-intents";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import {
  baseGraph,
  duplicateLabelsGraph,
} from "@/tests/fixtures/webmcp-graphs";
import { createWebMcpSession } from "@/tests/fixtures/webmcp-session";

const {
  store,
  read,
  install,
  getTool,
  tools: registered,
  dispose,
} = await createWebMcpSession();
const replace = getTool("replace_graph");
const summary = getTool("get_graph_summary");
const updateElements = getTool("update_graph_elements");
const layout = getTool("apply_layout");
const deleteElements = getTool("delete_graph_elements");
const history = getTool("edit_history");

// Root selection for tool calls must not depend on the editor's selection.
const currentRevision = await install(baseGraph);
store.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
const firstTree = (await layout.execute({
  kind: "tree",
  expectedRevision: currentRevision,
})) as { ok: boolean };
assert.equal(firstTree.ok, true);
const treeWithFirstSelected = store.get(graphAtom);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), baseGraph);
store.set(selectionAtom, { nodeIds: ["b"], edgeIds: [] });
const secondTree = (await layout.execute({
  kind: "tree",
  expectedRevision: (await read()).revision,
})) as { ok: boolean };
assert.equal(secondTree.ok, true);
assert.deepEqual(store.get(graphAtom), treeWithFirstSelected);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), baseGraph);

const alreadyCancelled = new AbortController();
alreadyCancelled.abort();
const revisionBeforeCancelledEdits = (await read()).revision;
const cancelledEdits = [
  [
    deleteElements,
    { nodes: [{ id: "a" }], expectedRevision: revisionBeforeCancelledEdits },
  ],
  [
    updateElements,
    {
      edges: [{ edge: { id: "ab" }, label: "cancelled" }],
      expectedRevision: revisionBeforeCancelledEdits,
    },
  ],
  [
    updateElements,
    {
      nodes: [{ node: { id: "a" }, label: "cancelled" }],
      expectedRevision: revisionBeforeCancelledEdits,
    },
  ],
  [
    replace,
    {
      input: serializeGraphModel(duplicateLabelsGraph),
      format: "json",
      expectedRevision: revisionBeforeCancelledEdits,
    },
  ],
] as const;
const cancelledResults = await Promise.all(
  cancelledEdits.map(([tool, payload]) =>
    tool.execute(payload, { signal: alreadyCancelled.signal }),
  ),
);
assert(cancelledResults.every((result) => !(result as { ok: boolean }).ok));
assert.deepEqual(store.get(graphAtom), baseGraph);

// Commands issued by the editor share the same history as WebMCP edits.
const userEdit = store.set(
  executeCommandAtom,
  updateNodeCommand("a", { label: "User edit" }),
);
assert.equal(userEdit.status, "applied");
const afterUserEdit = (await summary.execute({})) as {
  revision: string;
  history: { canUndo: boolean; undoLabel: string | null };
};
assert.equal(afterUserEdit.history.canUndo, true);
assert.equal(afterUserEdit.history.undoLabel, "Update node");
const undoUserEdit = (await history.execute({
  action: "undo",
  expectedRevision: afterUserEdit.revision,
})) as { ok: boolean; revision: string };
assert.equal(undoUserEdit.ok, true);
assert.deepEqual(store.get(graphAtom), baseGraph);
const redoUserEdit = (await history.execute({
  action: "redo",
  expectedRevision: undoUserEdit.revision,
})) as { ok: boolean };
assert.equal(redoUserEdit.ok, true);
assert.equal(store.get(graphAtom).nodes[0].label, "User edit");
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), baseGraph);
const beforeDisposeLayout = store.get(graphAtom);
const pendingAtDispose = layout.execute({
  kind: "force",
  expectedRevision: (await read()).revision,
});
dispose();
const disposedLayoutResult = (await pendingAtDispose) as { ok: boolean };
assert.equal(disposedLayoutResult.ok, false);
assert.deepEqual(store.get(graphAtom), beforeDisposeLayout);
assert.equal(registered.size, 0);

console.log("WebMCP layout, cancellation and history verification passed");

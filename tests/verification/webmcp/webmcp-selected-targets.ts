import assert from "node:assert/strict";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import { undoAtom } from "@/features/graph-editor/shell/state/history-atoms";
import {
  createWebMcpSession,
  executeTool,
} from "@/tests/fixtures/webmcp-session";
import { largeWebMcpGraph } from "@/tests/fixtures/webmcp-graphs";

const graph = largeWebMcpGraph();

// The selection is a separate mutable state: a graph revision cannot detect
// selection changes, including A → B → A. Each operation must use both tokens.
{
  const { call, dispose, store, selectionRevisions } =
    await createWebMcpSession(graph);
  const before = structuredClone(store.get(graphAtom));
  store.set(selectionAtom, { nodeIds: ["n996", "n997"], edgeIds: ["e1"] });
  const first = await selectionRevisions();
  assert.equal(
    (await selectionRevisions()).expectedSelectionRevision,
    first.expectedSelectionRevision,
  );
  store.set(selectionAtom, { nodeIds: ["n998"], edgeIds: [] });
  const second = await selectionRevisions();
  assert.equal(
    second.expectedRevision,
    first.expectedRevision,
    "selection must not alter graph revision",
  );
  assert.notEqual(
    second.expectedSelectionRevision,
    first.expectedSelectionRevision,
  );
  store.set(selectionAtom, { nodeIds: ["n996", "n997"], edgeIds: ["e1"] });
  const again = await selectionRevisions();
  assert.equal(again.expectedRevision, first.expectedRevision);
  assert.notEqual(
    again.expectedSelectionRevision,
    first.expectedSelectionRevision,
    "A → B → A must change the selection token",
  );

  const baseArgs = {
    selectedNodes: true,
    nodeColor: "red",
    expectedRevision: again.expectedRevision,
  };
  const missingToken = await call("update_graph_elements", baseArgs);
  assert.equal(missingToken.code, "invalid-input");
  assert.deepEqual(store.get(graphAtom), before);
  const staleSelection = await call("update_graph_elements", {
    ...baseArgs,
    expectedSelectionRevision: first.expectedSelectionRevision,
  });
  assert.equal(staleSelection.code, "stale-selection");
  assert.deepEqual(store.get(graphAtom), before);
  const staleDelete = await call("delete_graph_elements", {
    selectedNodes: true,
    expectedRevision: again.expectedRevision,
    expectedSelectionRevision: first.expectedSelectionRevision,
  });
  assert.equal(staleDelete.code, "stale-selection");
  assert.deepEqual(store.get(graphAtom), before);
  const missingDeleteToken = await call("delete_graph_elements", {
    selectedNodes: true,
    expectedRevision: again.expectedRevision,
  });
  assert.equal(missingDeleteToken.code, "invalid-input");
  const overlappingDelete = await call("delete_graph_elements", {
    selectedNodes: true,
    nodes: [{ id: "n1" }],
    ...again,
  });
  assert.equal(overlappingDelete.ok, false);
  const overlappingEdgeDelete = await call("delete_graph_elements", {
    selectedEdges: true,
    edges: [{ id: "e1" }],
    ...again,
  });
  assert.equal(overlappingEdgeDelete.ok, false);
  const overlappingEdgeEdit = await call("update_graph_elements", {
    selectedEdges: true,
    allEdges: true,
    edgeColor: "red",
    ...again,
  });
  assert.equal(overlappingEdgeEdit.ok, false);
  assert.deepEqual(store.get(graphAtom), before);

  for (const extra of [
    { allNodes: true },
    { nodes: [{ node: { id: "n1" } }] },
  ]) {
    // Each rejected request must preserve the graph for the next case.
    // oxlint-disable-next-line no-await-in-loop
    const result = await call("update_graph_elements", {
      ...baseArgs,
      ...extra,
      expectedSelectionRevision: again.expectedSelectionRevision,
    });
    assert.equal(result.ok, false);
    assert.deepEqual(store.get(graphAtom), before);
  }
  const aborted = new AbortController();
  aborted.abort();
  const cancelled = await call(
    "update_graph_elements",
    { ...baseArgs, expectedSelectionRevision: again.expectedSelectionRevision },
    aborted.signal,
  );
  assert.equal(cancelled.code, "cancelled");
  const cancelledDelete = await call(
    "delete_graph_elements",
    {
      selectedEdges: true,
      ...again,
    },
    aborted.signal,
  );
  assert.equal(cancelledDelete.code, "cancelled");
  assert.deepEqual(store.get(graphAtom), before);

  const applied = await call("update_graph_elements", {
    selectedNodes: true,
    selectedEdges: true,
    nodeColor: "red",
    edgeColor: "blue",
    ...again,
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.nodeCount, 2);
  assert.equal(applied.edgeCount, 1);
  assert.equal(applied.selectionRevision, again.expectedSelectionRevision);
  const expected = structuredClone(before);
  expected.nodes[995]!.color = "red";
  expected.nodes[996]!.color = "red";
  expected.edges[0]!.color = "blue";
  assert.deepEqual(store.get(graphAtom), expected);
  const staleGraph = await call("update_graph_elements", {
    ...baseArgs,
    expectedSelectionRevision: again.expectedSelectionRevision,
  });
  assert.equal(staleGraph.code, "stale-revision");
  assert.deepEqual(store.get(graphAtom), expected);
  store.set(undoAtom);
  assert.deepEqual(
    store.get(graphAtom),
    before,
    "one Undo restores all selected changes",
  );

  store.set(selectionAtom, { nodeIds: [], edgeIds: [] });
  const empty = await selectionRevisions();
  const emptyEdit = await call("update_graph_elements", {
    selectedNodes: true,
    nodeColor: "red",
    ...empty,
  });
  assert.equal(emptyEdit.code, "no-targets");
  const emptyDelete = await call("delete_graph_elements", {
    selectedEdges: true,
    ...empty,
  });
  assert.equal(emptyDelete.code, "no-targets");
  assert.deepEqual(store.get(graphAtom), before);
  dispose();
}

// "Selected elements" can include nodes, edges, or both. A request for both
// kinds must work when exactly one kind is selected, with a single Undo.
{
  const { call, dispose, store, selectionRevisions } =
    await createWebMcpSession(graph);
  const before = structuredClone(store.get(graphAtom));
  const bothTargets = { selectedNodes: true, selectedEdges: true };
  const bothColors = {
    ...bothTargets,
    nodeColor: "red",
    edgeColor: "blue",
  };

  store.set(selectionAtom, { nodeIds: ["n1", "n2"], edgeIds: [] });
  let current = await selectionRevisions();
  const nodesOnly = await call("update_graph_elements", {
    ...bothColors,
    ...current,
  });
  assert.equal(nodesOnly.ok, true);
  assert.equal(nodesOnly.nodeCount, 2);
  assert.equal(nodesOnly.edgeCount, 0);
  const nodesChanged = structuredClone(before);
  nodesChanged.nodes[0]!.color = "red";
  nodesChanged.nodes[1]!.color = "red";
  assert.deepEqual(store.get(graphAtom), nodesChanged);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  current = await selectionRevisions();
  const unavailableEdges = await call("update_graph_elements", {
    selectedEdges: true,
    edgeColor: "blue",
    ...current,
  });
  assert.equal(unavailableEdges.code, "no-targets");
  const unavailableEdgeDelete = await call("delete_graph_elements", {
    selectedEdges: true,
    ...current,
  });
  assert.equal(unavailableEdgeDelete.code, "no-targets");
  assert.deepEqual(store.get(graphAtom), before);
  const nodesDeleted = await call("delete_graph_elements", {
    ...bothTargets,
    ...current,
  });
  assert.equal(nodesDeleted.ok, true);
  assert.equal(nodesDeleted.deletedNodes, 2);
  const remainingNodes = before.nodes.filter(
    (node) => !["n1", "n2"].includes(node.id),
  );
  const remainingEdges = before.edges.filter(
    (edge) =>
      !["n1", "n2"].includes(edge.source) &&
      !["n1", "n2"].includes(edge.target),
  );
  assert.equal(
    nodesDeleted.deletedEdges,
    before.edges.length - remainingEdges.length,
  );
  assert.deepEqual(store.get(graphAtom), {
    ...before,
    nodes: remainingNodes,
    edges: remainingEdges,
  });
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  store.set(selectionAtom, { nodeIds: [], edgeIds: ["e1", "e2"] });
  current = await selectionRevisions();
  const edgesOnly = await call("update_graph_elements", {
    ...bothColors,
    ...current,
  });
  assert.equal(edgesOnly.ok, true);
  assert.equal(edgesOnly.nodeCount, 0);
  assert.equal(edgesOnly.edgeCount, 2);
  const edgesChanged = structuredClone(before);
  edgesChanged.edges[0]!.color = "blue";
  edgesChanged.edges[1]!.color = "blue";
  assert.deepEqual(store.get(graphAtom), edgesChanged);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  current = await selectionRevisions();
  const unavailableNodes = await call("update_graph_elements", {
    selectedNodes: true,
    nodeColor: "red",
    ...current,
  });
  assert.equal(unavailableNodes.code, "no-targets");
  const unavailableNodeDelete = await call("delete_graph_elements", {
    selectedNodes: true,
    ...current,
  });
  assert.equal(unavailableNodeDelete.code, "no-targets");
  assert.deepEqual(store.get(graphAtom), before);
  const edgesDeleted = await call("delete_graph_elements", {
    ...bothTargets,
    ...current,
  });
  assert.equal(edgesDeleted.ok, true);
  assert.equal(edgesDeleted.deletedNodes, 0);
  assert.equal(edgesDeleted.deletedEdges, 2);
  assert.deepEqual(store.get(graphAtom), {
    ...before,
    edges: before.edges.filter((edge) => !["e1", "e2"].includes(edge.id)),
  });
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  store.set(selectionAtom, { nodeIds: [], edgeIds: [] });
  current = await selectionRevisions();
  const noElements = await call("update_graph_elements", {
    ...bothColors,
    ...current,
  });
  assert.equal(noElements.code, "no-targets");
  const nothingToDelete = await call("delete_graph_elements", {
    ...bothTargets,
    ...current,
  });
  assert.equal(nothingToDelete.code, "no-targets");
  assert.deepEqual(store.get(graphAtom), before);
  dispose();
}

// A selected target can be combined with explicit targets of the other kind.
{
  const { call, dispose, store, selectionRevisions } =
    await createWebMcpSession(graph);
  const before = structuredClone(store.get(graphAtom));
  store.set(selectionAtom, { nodeIds: ["n1"], edgeIds: [] });
  const edited = await call("update_graph_elements", {
    selectedNodes: true,
    nodeColor: "red",
    edges: [{ edge: { id: "e4" }, weight: 99 }],
    ...(await selectionRevisions()),
  });
  assert.equal(edited.ok, true);
  assert.equal(edited.nodeCount, 1);
  assert.equal(edited.edgeCount, 1);
  const expected = structuredClone(before);
  expected.nodes[0]!.color = "red";
  expected.edges[3]!.weight = "99";
  assert.deepEqual(store.get(graphAtom), expected);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  store.set(selectionAtom, { nodeIds: [], edgeIds: ["e1"] });
  const removed = await call("delete_graph_elements", {
    selectedEdges: true,
    nodes: [{ id: "n5" }],
    ...(await selectionRevisions()),
  });
  assert.equal(removed.ok, true);
  assert.equal(removed.deletedNodes, 1);
  const remainingEdges = before.edges.filter(
    (edge) => edge.id !== "e1" && edge.source !== "n5" && edge.target !== "n5",
  );
  assert.equal(
    removed.deletedEdges,
    before.edges.length - remainingEdges.length,
  );
  assert.deepEqual(store.get(graphAtom), {
    ...before,
    nodes: before.nodes.filter((node) => node.id !== "n5"),
    edges: remainingEdges,
  });
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);
  dispose();
}

// Selected-ID previews are bounded, but the selected operation applies to
// the complete selection rather than silently dropping entries after 10.
{
  const {
    call,
    dispose,
    store,
    selectionRevisions,
    summary: readSummary,
  } = await createWebMcpSession(graph);
  const before = structuredClone(store.get(graphAtom));
  store.set(selectionAtom, {
    nodeIds: before.nodes.map((node) => node.id),
    edgeIds: before.edges.map((edge) => edge.id),
  });
  const summary = await readSummary();
  const { selection } = summary;
  assert.equal(selection.nodeCount, 1_000);
  assert.equal(selection.edgeCount, 5_000);
  assert.equal(selection.nodeIdsTruncated, true);
  assert.equal(selection.edgeIdsTruncated, true);
  assert(JSON.stringify(summary).length <= 16_000);
  const updated = await call("update_graph_elements", {
    selectedNodes: true,
    selectedEdges: true,
    nodeColor: "red",
    edgeColor: "blue",
    expectedRevision: summary.revision,
    expectedSelectionRevision: selection.revision,
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.nodeCount, 1_000);
  assert.equal(updated.edgeCount, 5_000);
  const changed = store.get(graphAtom);
  assert(changed.nodes.every((node) => node.color === "red"));
  assert(changed.edges.every((edge) => edge.color === "blue"));
  assert.deepEqual(changed.settings, before.settings);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);

  const beforeDelete = await selectionRevisions();
  const deleted = await call("delete_graph_elements", {
    selectedNodes: true,
    selectedEdges: true,
    ...beforeDelete,
  });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.deletedNodes, 1_000);
  assert.equal(
    deleted.deletedEdges,
    5_000,
    "connected selected edges count only once",
  );
  assert.equal(store.get(graphAtom).nodes.length, 0);
  assert.equal(store.get(graphAtom).edges.length, 0);
  assert.notEqual(
    deleted.selectionRevision,
    beforeDelete.expectedSelectionRevision,
  );
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);
  dispose();
}

// Selection revisions from a disposed editor session cannot authorize a new one.
{
  const first = await createWebMcpSession(graph);
  first.store.set(selectionAtom, { nodeIds: ["n1"], edgeIds: [] });
  const old = await first.selectionRevisions();
  const oldUpdate = first.getTool("update_graph_elements");
  first.dispose();
  assert.equal(first.tools.size, 0);
  const afterDispose = await executeTool(oldUpdate, {
    selectedNodes: true,
    nodeColor: "red",
    ...old,
  });
  assert.equal(afterDispose.code, "cancelled");
  assert.deepEqual(first.store.get(graphAtom), graph);
  const next = await createWebMcpSession(graph);
  next.store.set(selectionAtom, { nodeIds: ["n1"], edgeIds: [] });
  const current = await next.selectionRevisions();
  assert.notEqual(
    old.expectedSelectionRevision,
    current.expectedSelectionRevision,
  );
  const rejected = await next.call("update_graph_elements", {
    selectedNodes: true,
    nodeColor: "red",
    expectedRevision: current.expectedRevision,
    expectedSelectionRevision: old.expectedSelectionRevision,
  });
  assert.equal(rejected.code, "stale-selection");
  assert.deepEqual(next.store.get(graphAtom), graph);
  next.dispose();
}

console.log("WebMCP selected target and revision checks passed");

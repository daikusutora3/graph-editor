import assert from "node:assert/strict";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { getStorageSnapshot } from "@/features/graph-editor/adapters/browser/stored-graph";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import {
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import {
  baseGraph,
  duplicateLabelsGraph,
} from "@/tests/fixtures/webmcp-graphs";
import { createWebMcpSession } from "@/tests/fixtures/webmcp-session";

const { store, read, getTool, dispose } = await createWebMcpSession(baseGraph);
const replace = getTool("replace_graph");
const summary = getTool("get_graph_summary");
const updateElements = getTool("update_graph_elements");
const addEdge = getTool("add_edge");
const addNode = getTool("add_node");
const layout = getTool("apply_layout");
const selectElements = getTool("select_graph_elements");

const nodePage = (await summary.execute({
  section: "nodes",
  offset: 0,
  limit: 1,
})) as {
  revision: string;
  nodeCount: number;
  edgeCount: number;
  items: Array<{ id: string }>;
  nextOffset: number | null;
};
assert.equal(nodePage.nodeCount, 2);
assert.equal(nodePage.edgeCount, 1);
assert.deepEqual(
  nodePage.items.map((node) => node.id),
  ["a"],
);
assert.equal(nodePage.nextOffset, 1);
const beforeSelect = (await summary.execute({})) as {
  revision: string;
  selection: { revision: string };
};
const selectResult = (await selectElements.execute({
  nodeFilter: { neighborOf: { node: { id: "a" } } },
  expectedRevision: beforeSelect.revision,
  expectedSelectionRevision: beforeSelect.selection.revision,
})) as Record<string, unknown>;
assert.equal(selectResult.ok, true);
assert.equal("storage" in selectResult, false);
assert.deepEqual(store.get(selectionAtom), { nodeIds: ["b"], edgeIds: [] });
assert.deepEqual(store.get(graphAtom), baseGraph);
store.set(selectionAtom, { nodeIds: [], edgeIds: [] });
const nextNodePage = (await summary.execute({
  section: "nodes",
  offset: 1,
  limit: 1,
  expectedRevision: nodePage.revision,
})) as {
  items: Array<{ id: string }>;
  nextOffset: number | null;
};
assert.deepEqual(
  nextNodePage.items.map((node) => node.id),
  ["b"],
);
assert.equal(nextNodePage.nextOffset, null);
const edgePage = (await summary.execute({ section: "edges", limit: 1 })) as {
  items: Array<{ id: string }>;
};
assert.deepEqual(
  edgePage.items.map((edge) => edge.id),
  ["ab"],
);
assert.equal(
  ((await summary.execute({ limit: 11 })) as { ok: boolean }).ok,
  false,
);

const rename = (await updateElements.execute({
  nodes: [{ node: { label: "A" }, label: "Start", color: "blue" }],
  expectedRevision: nodePage.revision,
})) as { ok: boolean; revision: string; nodeCount: number };
assert.equal(rename.ok, true);
assert.equal(rename.nodeCount, 1);
assert.deepEqual(store.get(graphAtom).nodes[0], {
  ...baseGraph.nodes[0],
  label: "Start",
  color: "blue",
});
assert.deepEqual(store.get(graphAtom).nodes[1], baseGraph.nodes[1]);
assert.deepEqual(store.get(graphAtom).edges, baseGraph.edges);
const secondRename = (await updateElements.execute({
  nodes: [{ node: { id: "a" }, label: "Origin" }],
  expectedRevision: rename.revision,
})) as { ok: boolean; revision: string };
assert.equal(secondRename.ok, true);
assert.equal(store.get(graphAtom).nodes[0]?.color, "blue");
store.set(undoAtom);
assert.equal(store.get(graphAtom).nodes[0]?.label, "Start");
const staleUpdate = (await updateElements.execute({
  nodes: [{ node: { id: "a" }, label: "Wrong" }],
  expectedRevision: nodePage.revision,
})) as { ok: boolean; code: string };
assert.equal(staleUpdate.code, "stale-revision");
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), baseGraph);
store.set(redoAtom);
assert.equal(store.get(graphAtom).nodes[0]?.label, "Start");

const beforeEdge = await read();
const edge = (await addEdge.execute({
  source: { label: "Start" },
  target: { id: "b" },
  expectedRevision: beforeEdge.revision,
})) as { ok: boolean; revision: string; edgeId: string };
assert.equal(edge.ok, true);
assert.deepEqual(store.get(graphAtom).edges.at(-1), {
  id: edge.edgeId,
  source: "a",
  target: "b",
});
assert.deepEqual(store.get(graphAtom).nodes[0], {
  ...baseGraph.nodes[0],
  label: "Start",
  color: "blue",
});
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom).edges, baseGraph.edges);

const revisionBeforeDuplicate = (await read()).revision;
const duplicateResult = (await replace.execute({
  input: serializeGraphModel(duplicateLabelsGraph),
  format: "json",
  expectedRevision: revisionBeforeDuplicate,
})) as { ok: boolean; revision: string };
assert.equal(duplicateResult.ok, true);
const ambiguous = (await updateElements.execute({
  nodes: [{ node: { label: "same" }, label: "changed" }],
  expectedRevision: duplicateResult.revision,
})) as { ok: boolean; code: string };
assert.equal(ambiguous.code, "ambiguous-node");
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const ambiguousEdge = (await addEdge.execute({
  source: { label: "same" },
  target: { id: "b" },
  expectedRevision: duplicateResult.revision,
})) as { ok: boolean; code: string };
assert.equal(ambiguousEdge.code, "ambiguous-node");
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);

const impossible = (await layout.execute({
  kind: "dagLayer",
  expectedRevision: duplicateResult.revision,
})) as { ok: boolean; code: string };
assert.equal(impossible.code, "dagRequiresDirected");
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const cancel = new AbortController();
cancel.abort();
const cancelled = (await layout.execute(
  { kind: "circle", expectedRevision: duplicateResult.revision },
  { signal: cancel.signal },
)) as { ok: boolean; code: string };
assert.equal(cancelled.code, "cancelled");
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const cancelInProgress = new AbortController();
const pendingLayout = layout.execute(
  { kind: "force", expectedRevision: duplicateResult.revision },
  { signal: cancelInProgress.signal },
);
cancelInProgress.abort();
const interrupted = (await pendingLayout) as { ok: boolean };
assert.equal(interrupted.ok, false);
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const moved = (await layout.execute({
  kind: "circle",
  expectedRevision: duplicateResult.revision,
})) as { ok: boolean; revision: string };
assert.equal(moved.ok, true);
assert.notDeepEqual(store.get(graphAtom), duplicateLabelsGraph);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);

const custom = {
  ...baseGraph,
  settings: {
    ...baseGraph.settings,
    directed: true,
    weighted: true,
    indexBase: 1 as const,
    allowSelfLoops: false,
    snapToGrid: true,
  },
};
const beforeCustom = (await read()).revision;
const customResult = (await replace.execute({
  input: serializeGraphModel(custom),
  format: "json",
  expectedRevision: beforeCustom,
})) as { ok: boolean; revision: string };
assert.equal(customResult.ok, true);
const textImport = (await replace.execute({
  input: "3 2\n1 2 4\n2 3 5",
  format: "contest-edge-list",
  expectedRevision: customResult.revision,
})) as { ok: boolean; revision: string };
assert.equal(textImport.ok, true);
assert.deepEqual(store.get(graphAtom).settings, custom.settings);
const loop = (await addEdge.execute({
  source: { label: "1" },
  target: { label: "1" },
  expectedRevision: textImport.revision,
})) as { ok: boolean; code: string };
assert.equal(loop.code, "edge-not-allowed");
assert.equal(store.get(graphAtom).edges.length, 2);
const numericWeight = (await addEdge.execute({
  source: { label: "1" },
  target: { label: "3" },
  weight: 7,
  expectedRevision: textImport.revision,
})) as { ok: boolean; revision: string };
assert.equal(numericWeight.ok, true);
assert.equal(store.get(graphAtom).edges.at(-1)?.weight, "7");
const invalidWeight = (await addEdge.execute({
  source: { label: "1" },
  target: { label: "3" },
  weight: Number.POSITIVE_INFINITY,
  expectedRevision: numericWeight.revision,
})) as { ok: boolean; code: string };
assert.equal(invalidWeight.code, "invalid-input");
const blankWeight = (await addEdge.execute({
  source: { label: "1" },
  target: { label: "3" },
  weight: "   ",
  expectedRevision: numericWeight.revision,
})) as { ok: boolean };
assert.equal(blankWeight.ok, true);
assert.equal(store.get(graphAtom).edges.at(-1)?.weight, "1");
const beforeNewNode = store.get(graphAtom);
const firstPage = (await summary.execute({ section: "nodes", limit: 1 })) as {
  revision: string;
};
const newNode = (await addNode.execute({
  label: "  Extra  ",
  position: { x: 500, y: -250 },
  expectedRevision: firstPage.revision,
})) as { ok: boolean; nodeId: string; revision: string };
assert.equal(newNode.ok, true);
assert.deepEqual(store.get(graphAtom).nodes.slice(0, -1), beforeNewNode.nodes);
assert.deepEqual(store.get(graphAtom).edges, beforeNewNode.edges);
assert.deepEqual(store.get(graphAtom).settings, beforeNewNode.settings);
assert.deepEqual(store.get(graphAtom).nodes.at(-1), {
  id: newNode.nodeId,
  label: "Extra",
  order: beforeNewNode.nodes.length,
  x: 500,
  y: -250,
});
const oldPage = (await summary.execute({
  section: "nodes",
  offset: 1,
  limit: 1,
  expectedRevision: firstPage.revision,
})) as { ok: boolean; code: string };
assert.equal(oldPage.code, "stale-revision");
const oldAdd = (await addNode.execute({
  expectedRevision: firstPage.revision,
})) as { ok: boolean; code: string };
assert.equal(oldAdd.code, "stale-revision");
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), beforeNewNode);
store.set(redoAtom);
assert.equal(store.get(graphAtom).nodes.at(-1)?.id, newNode.nodeId);
const afterRedoNode = await read();
const automatic = (await addNode.execute({
  expectedRevision: afterRedoNode.revision,
})) as { ok: boolean; nodeId: string };
assert.equal(automatic.ok, true);
const automaticNode = store.get(graphAtom).nodes.at(-1)!;
assert.equal(automaticNode.id, automatic.nodeId);
assert(
  !store
    .get(graphAtom)
    .nodes.slice(0, -1)
    .some((node) => node.label === automaticNode.label),
);
assert(
  !store
    .get(graphAtom)
    .nodes.slice(0, -1)
    .some((node) => node.x === automaticNode.x && node.y === automaticNode.y),
);

// Selection and storage state are reported independently of graph revisions.
const revisionBeforeSelection = (await read()).revision;
store.set(selectionAtom, { nodeIds: [newNode.nodeId], edgeIds: [] });
const selectedSummary = (await summary.execute({})) as {
  revision: string;
  selection: {
    revision: string;
    nodeCount: number;
    edgeCount: number;
    nodeIds: string[];
  };
  storage: { status: string; scope: string };
};
assert.equal(selectedSummary.revision, revisionBeforeSelection);
assert.equal(typeof selectedSummary.selection.revision, "string");
assert.deepEqual(selectedSummary.selection, {
  revision: selectedSummary.selection.revision,
  nodeCount: 1,
  edgeCount: 0,
  nodeIds: [newNode.nodeId],
  edgeIds: [],
  nodeIdsTruncated: false,
  edgeIdsTruncated: false,
});
assert.equal(selectedSummary.storage.status, getStorageSnapshot().status);
assert.equal(selectedSummary.storage.scope, "original");

dispose();

console.log("WebMCP editing and selection verification passed");

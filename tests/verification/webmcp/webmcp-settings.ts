import assert from "node:assert/strict";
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

const { store, read, install, getTool, dispose } = await createWebMcpSession();
const get = getTool("get_graph");
const updateElements = getTool("update_graph_elements");
const deleteElements = getTool("delete_graph_elements");
const updateSettings = getTool("update_graph_settings");

let currentRevision = await install(baseGraph);
const numericExport = (await get.execute({ format: "edge-list" })) as {
  ok: boolean;
  nodeLabelsRenumbered: boolean;
};
assert.equal(numericExport.ok, true);
assert.equal(numericExport.nodeLabelsRenumbered, true);
const numericFixture = {
  ...baseGraph,
  nodes: baseGraph.nodes.map((node, index) => ({
    ...node,
    label: String(index + baseGraph.settings.indexBase),
  })),
};
currentRevision = await install(numericFixture);
assert.equal(
  (
    (await get.execute({ format: "edge-list" })) as {
      nodeLabelsRenumbered: boolean;
    }
  ).nodeLabelsRenumbered,
  false,
);
assert.equal(
  "nodeLabelsRenumbered" in ((await get.execute({ format: "json" })) as object),
  false,
);

const settingsChange = (await updateSettings.execute({
  weighted: true,
  directed: true,
  indexBase: numericFixture.settings.indexBase === 0 ? 1 : 0,
  expectedRevision: currentRevision,
})) as {
  ok: boolean;
  revision: string;
  relabeledNodes: number;
  initializedWeights: number;
};
assert.equal(settingsChange.ok, true);
assert.equal(settingsChange.relabeledNodes, 2);
assert.equal(settingsChange.initializedWeights, 1);
assert.equal(store.get(graphAtom).edges[0].weight, "1");
assert.equal(store.get(graphAtom).nodes[0].x, numericFixture.nodes[0].x);
const weightedGraph = store.get(graphAtom);
assert.equal(
  (
    (await updateSettings.execute({
      expectedRevision: settingsChange.revision,
    })) as { code: string }
  ).code,
  "invalid-input",
);
assert.equal(
  (
    (await updateSettings.execute({
      directed: false,
      expectedRevision: currentRevision,
    })) as { code: string }
  ).code,
  "stale-revision",
);
assert.deepEqual(store.get(graphAtom), weightedGraph);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), numericFixture);
store.set(redoAtom);
assert.deepEqual(store.get(graphAtom), weightedGraph);

const edgeUpdate = (await updateElements.execute({
  edges: [{ edge: { id: "ab" }, weight: 7, label: "cost", color: "blue" }],
  expectedRevision: (await read()).revision,
})) as { ok: boolean; revision: string };
assert.equal(edgeUpdate.ok, true);
assert.deepEqual(store.get(graphAtom).edges[0], {
  ...weightedGraph.edges[0],
  weight: "7",
  label: "cost",
  color: "blue",
});
assert.deepEqual(store.get(graphAtom).nodes, weightedGraph.nodes);
const changedEdgeGraph = store.get(graphAtom);
assert.equal(
  (
    (await updateElements.execute({
      edges: [{ edge: { id: "missing" }, label: "x" }],
      expectedRevision: edgeUpdate.revision,
    })) as { code: string }
  ).code,
  "edge-not-found",
);
assert.equal(
  (
    (await updateElements.execute({
      edges: [{ edge: { id: "ab" }, label: "x" }],
      expectedRevision: currentRevision,
    })) as { code: string }
  ).code,
  "stale-revision",
);
assert.deepEqual(store.get(graphAtom), changedEdgeGraph);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), weightedGraph);
store.set(redoAtom);
assert.deepEqual(store.get(graphAtom), changedEdgeGraph);

const hiddenWeights = (await updateSettings.execute({
  weighted: false,
  expectedRevision: (await read()).revision,
})) as { ok: boolean; revision: string };
assert.equal(hiddenWeights.ok, true);
assert.equal(store.get(graphAtom).edges[0].weight, "7");
assert.equal(
  (
    (await updateElements.execute({
      edges: [{ edge: { id: "ab" }, weight: 2 }],
      expectedRevision: hiddenWeights.revision,
    })) as { code: string }
  ).code,
  "unweighted-graph",
);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), changedEdgeGraph);

const parallel = {
  ...baseGraph,
  edges: [...baseGraph.edges, { id: "ba", source: "b", target: "a" }],
};
currentRevision = await install(parallel);
assert.equal(
  (
    (await updateElements.execute({
      edges: [
        {
          edge: { source: { id: "a" }, target: { id: "b" } },
          label: "ambiguous",
        },
      ],
      expectedRevision: currentRevision,
    })) as { code: string }
  ).code,
  "ambiguous-edge",
);
assert.deepEqual(store.get(graphAtom), parallel);
const preciseEdge = (await updateElements.execute({
  edges: [{ edge: { id: "ba" }, label: "specific" }],
  expectedRevision: currentRevision,
})) as { ok: boolean };
assert.equal(preciseEdge.ok, true);
assert.deepEqual(store.get(graphAtom).edges[0], parallel.edges[0]);
assert.equal(store.get(graphAtom).edges[1].label, "specific");
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), parallel);

currentRevision = await install(duplicateLabelsGraph);
assert.equal(
  (
    (await deleteElements.execute({
      nodes: [{ label: "same" }],
      expectedRevision: currentRevision,
    })) as { code: string }
  ).code,
  "ambiguous-node",
);
assert.equal(
  (
    (await deleteElements.execute({
      edges: [{ id: "missing" }],
      expectedRevision: currentRevision,
    })) as { code: string }
  ).code,
  "edge-not-found",
);
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const deletedNode = (await deleteElements.execute({
  nodes: [{ id: "a" }],
  expectedRevision: currentRevision,
})) as { ok: boolean; deletedNodes: number; deletedEdges: number };
assert.equal(deletedNode.ok, true);
assert.equal(deletedNode.deletedNodes, 1);
assert.equal(deletedNode.deletedEdges, 1);
assert.deepEqual(store.get(graphAtom).nodes, [duplicateLabelsGraph.nodes[1]]);
assert.deepEqual(store.get(graphAtom).edges, []);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);
const deletedEdge = (await deleteElements.execute({
  edges: [{ id: "ab" }],
  expectedRevision: (await read()).revision,
})) as { ok: boolean; deletedNodes: number; deletedEdges: number };
assert.equal(deletedEdge.ok, true);
assert.equal(deletedEdge.deletedNodes, 0);
assert.equal(deletedEdge.deletedEdges, 1);
assert.deepEqual(store.get(graphAtom).nodes, duplicateLabelsGraph.nodes);
store.set(undoAtom);
assert.deepEqual(store.get(graphAtom), duplicateLabelsGraph);

dispose();

console.log("WebMCP settings, weights and deletion verification passed");

import assert from "node:assert/strict";

import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import { undoAtom } from "@/features/graph-editor/shell/state/history-atoms";
import { createWebMcpSession } from "@/tests/fixtures/webmcp-session";

import { largeWebMcpGraph } from "@/tests/fixtures/webmcp-graphs";
const graph = largeWebMcpGraph();

{
  const { call, dispose, store } = await createWebMcpSession(graph);
  const before = structuredClone(store.get(graphAtom));
  const summary = await call("get_graph_summary", {});
  assert.equal(summary.ok, true);
  assert.equal(summary.nodeCount, 1_000);
  assert.equal(summary.edgeCount, 5_000);
  assert(JSON.stringify(summary).length <= 16_000);
  const revision = summary.revision;
  assert.equal(typeof revision, "string");

  const exportLimited = await call("get_graph", { format: "json" });
  assert.equal(exportLimited.ok, false);
  assert.equal(exportLimited.code, "output-too-large");
  assert.equal(exportLimited.revision, revision);
  assert((exportLimited.outputChars as number) > 16_000);
  assert.equal("graph" in exportLimited, false);
  assert(JSON.stringify(exportLimited).length <= 16_000);
  const defaultExport = await call("get_graph", {});
  assert.equal(defaultExport.ok, false);
  assert.equal(defaultExport.code, "output-too-large");
  assert.equal("graph" in defaultExport, false);
  const exportAllowed = await call("get_graph", {
    format: "json",
    allowLargeOutput: true,
  });
  assert.equal(exportAllowed.ok, true);
  assert.deepEqual(JSON.parse(exportAllowed.graph as string), before);

  const latePage = await call("get_graph_summary", {
    section: "nodes",
    offset: 990,
    limit: 10,
    expectedRevision: revision,
  });
  assert.equal(latePage.ok, true);
  assert(JSON.stringify(latePage).length <= 16_000);
  assert.equal((latePage.items as unknown[]).length, 10);
  assert.equal(latePage.nextOffset, null);

  const duplicate = await call("find_graph_elements", {
    node: { label: "997" },
    offset: 0,
    limit: 1,
    expectedRevision: revision,
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.matchCount, 2);
  assert.equal((duplicate.items as { id: string }[])[0]?.id, "n997");
  assert.equal(duplicate.nextOffset, 1);
  assert(JSON.stringify(duplicate).length <= 12_000);
  const second = await call("find_graph_elements", {
    node: { label: "997" },
    offset: 1,
    limit: 1,
    expectedRevision: revision,
  });
  assert.equal((second.items as { id: string }[])[0]?.id, "n1000");
  assert.equal(second.nextOffset, null);

  const parallel = await call("find_graph_elements", {
    edge: { source: { label: "999" }, target: { label: "998" } },
    limit: 2,
    expectedRevision: revision,
  });
  assert.equal(parallel.ok, true);
  assert.equal(
    parallel.matchCount,
    5,
    "undirected endpoints work in either order",
  );
  assert.equal((parallel.items as unknown[]).length, 2);
  assert.equal(parallel.nextOffset, 2);
  assert(JSON.stringify(parallel).length <= 12_000);

  const ambiguous = await call("update_graph_elements", {
    nodes: [
      { node: { label: "996" }, color: "red" },
      { node: { label: "997" }, color: "red" },
    ],
    expectedRevision: revision,
  });
  assert.equal(ambiguous.code, "ambiguous-node");
  assert.deepEqual(store.get(graphAtom), before);
  const changed = await call("update_graph_elements", {
    nodes: [{ node: { label: "996" }, color: "red" }],
    edges: [{ edge: { id: "e4999" }, weight: 42 }],
    expectedRevision: revision,
  });
  assert.equal(changed.ok, true);
  const expected = structuredClone(before);
  expected.nodes[995]!.color = "red";
  expected.edges[4998]!.weight = "42";
  assert.deepEqual(
    store.get(graphAtom),
    expected,
    "unrelated data survives the edit",
  );
  const stale = await call("find_graph_elements", {
    node: { label: "997" },
    expectedRevision: revision,
  });
  assert.equal(stale.code, "stale-revision");
  store.set(undoAtom);
  assert.deepEqual(
    store.get(graphAtom),
    before,
    "one Undo reverts the entire edit",
  );
  const directed: GraphModel = {
    ...before,
    settings: { ...before.settings, directed: true },
  };
  store.set(syncExternalGraphAtom, directed);
  const reverseInDirectedGraph = await call("find_graph_elements", {
    edge: { source: { label: "999" }, target: { label: "998" } },
  });
  assert.equal(reverseInDirectedGraph.ok, true);
  assert.equal(reverseInDirectedGraph.matchCount, 0);
  const forwardInDirectedGraph = await call("find_graph_elements", {
    edge: { source: { label: "998" }, target: { label: "999" } },
  });
  assert.equal(forwardInDirectedGraph.ok, true);
  assert.equal(forwardInDirectedGraph.matchCount, 5);
  dispose();
}

// Valid imported IDs can be much larger than an output budget: never truncate
// an ID into a different selector, and never return an oversized page.
{
  const hugeId = `node-${"x".repeat(20_000)}`;
  const graphWithHugeId: GraphModel = {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "small", label: "small", order: 0, x: 0, y: 0 },
      { id: hugeId, label: "huge", order: 1, x: 100, y: 0 },
      { id: "last", label: "last", order: 2, x: 200, y: 0 },
    ],
    edges: [{ id: "huge-edge", source: hugeId, target: "last" }],
  };
  const { call, dispose, store } = await createWebMcpSession(graphWithHugeId);
  store.set(selectionAtom, { nodeIds: ["small", hugeId], edgeIds: [] });
  const summary = await call("get_graph_summary", {});
  assert.equal(summary.ok, true);
  assert(JSON.stringify(summary).length <= 16_000);
  const selection = summary.selection as {
    nodeCount: number;
    nodeIds: string[];
    nodeIdsTruncated: boolean;
  };
  assert.equal(selection.nodeCount, 2);
  assert.equal(selection.nodeIdsTruncated, true);
  assert(selection.nodeIds.every((id) => id === "small" || id === hugeId));
  assert(!selection.nodeIds.includes(hugeId));

  const firstPage = await call("get_graph_summary", {
    section: "nodes",
    offset: 0,
    limit: 3,
  });
  assert.equal(firstPage.ok, true);
  assert(JSON.stringify(firstPage).length <= 16_000);
  assert.deepEqual(
    (firstPage.items as { id: string }[]).map(({ id }) => id),
    ["small"],
  );
  assert.equal(firstPage.nextOffset, 1);
  const blockedPage = await call("get_graph_summary", {
    section: "nodes",
    offset: 1,
    limit: 1,
  });
  assert.equal(blockedPage.ok, false);
  assert.equal(blockedPage.code, "output-too-large");
  assert(JSON.stringify(blockedPage).length <= 16_000);
  const blockedFind = await call("find_graph_elements", {
    node: { label: "huge" },
  });
  assert.equal(blockedFind.ok, false);
  assert.equal(blockedFind.code, "element-too-large");
  assert(JSON.stringify(blockedFind).length <= 12_000);
  assert.deepEqual(store.get(graphAtom), graphWithHugeId);
  dispose();
}

console.log("Large graph WebMCP verification passed");

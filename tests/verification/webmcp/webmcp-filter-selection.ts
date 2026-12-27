import assert from "node:assert/strict";
import { createToolContext } from "@/tests/fixtures/webmcp-session";
import { weightedFilterGraph as fixture } from "@/tests/fixtures/webmcp-graphs";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import { undoAtom } from "@/features/graph-editor/shell/state/history-atoms";
import { createFilterSelectionTool } from "@/features/graph-editor/webmcp/filter-selection-tool";
import { createRelativeLayoutTool } from "@/features/graph-editor/webmcp/relative-layout-tool";
import { createBatchDeleteTool } from "@/features/graph-editor/webmcp/batch-delete-tool";

const context = createToolContext(fixture);
const { store } = context;
const select = createFilterSelectionTool(context);
const move = createRelativeLayoutTool(context);
const remove = createBatchDeleteTool(context);
store.set(selectionAtom, { nodeIds: ["d"], edgeIds: ["ab"] });
const call = async (input: Record<string, unknown>, signal?: AbortSignal) =>
  (await select.execute(
    {
      expectedRevision: context.revision(),
      expectedSelectionRevision: context.selectionRevision(),
      ...input,
    },
    signal ? { signal } : undefined,
  )) as {
    ok: boolean;
    code?: string;
    nodeCount?: number;
    edgeCount?: number;
    selectionRevision?: string;
    nonNumericWeights?: number;
    status?: string;
  };

// Replace both selected types, return the new revision, then move in one undo step.
{
  const original = structuredClone(store.get(graphAtom));
  const result = await call({ nodeFilter: { color: "blue" } });
  assert.equal(result.ok, true);
  assert.equal(result.nodeCount, 2);
  assert.deepEqual(store.get(selectionAtom), {
    nodeIds: ["a", "c"],
    edgeIds: [],
  });
  assert.equal(result.selectionRevision, context.selectionRevision());
  assert.deepEqual(store.get(graphAtom), original);
  const unchanged = await call({ nodeFilter: { color: "blue" } });
  assert.equal(unchanged.status, "unchanged");
  assert.equal(unchanged.selectionRevision, result.selectionRevision);
  const moved = (await move.execute({
    operation: "translate",
    selectedNodes: true,
    dx: 50,
    dy: 0,
    expectedRevision: context.revision(),
    expectedSelectionRevision: result.selectionRevision,
  })) as { ok: boolean };
  assert.equal(moved.ok, true);
  assert.equal(store.get(graphAtom).nodes[0].x, 60);
  assert.equal(store.get(graphAtom).nodes[2].x, 260);
  assert.equal(store.get(graphAtom).nodes[1].x, 110);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), original);
}
// Matching is shared with color edits, including exact decimals and skipped weights.
{
  const original = structuredClone(store.get(graphAtom));
  const result = await call({ edgeFilter: { minWeight: "9007199254740993" } });
  assert.equal(result.edgeCount, 1);
  assert.equal(result.nonNumericWeights, 1);
  assert.deepEqual(store.get(selectionAtom), { nodeIds: [], edgeIds: ["bc"] });
  const deleted = (await remove.execute({
    selectedEdges: true,
    expectedRevision: context.revision(),
    expectedSelectionRevision: result.selectionRevision,
  })) as { ok: boolean };
  assert.equal(deleted.ok, true);
  assert.deepEqual(
    store.get(graphAtom).edges.map((edge) => edge.id),
    ["ab", "bd"],
  );
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), original);
}
// Every invalid, ambiguous, stale, cancelled, or empty result preserves selection and graph.
{
  const original = structuredClone(store.get(graphAtom));
  const selection = structuredClone(store.get(selectionAtom));
  for (const [input, code] of [
    [{}, "invalid-input"],
    [{ nodeFilter: {} }, "invalid-input"],
    [{ nodeFilter: { color: "Blue" } }, "invalid-input"],
    [
      { nodeFilter: { neighborOf: { node: { label: "C" } } } },
      "ambiguous-node",
    ],
    [{ nodeFilter: { color: "red" } }, "no-targets"],
    [
      {
        nodeFilter: { color: "blue" },
        edgeFilter: { minWeight: "9999999999999999999" },
      },
      "no-targets",
    ],
    [
      { nodeFilter: { color: "blue" }, expectedRevision: "old" },
      "stale-revision",
    ],
    [
      { nodeFilter: { color: "blue" }, expectedSelectionRevision: "old" },
      "stale-selection",
    ],
  ] as const) {
    // Each rejection must leave the same graph and selection unchanged.
    // oxlint-disable-next-line no-await-in-loop
    assert.equal((await call(input)).code, code);
    assert.deepEqual(store.get(selectionAtom), selection);
    assert.deepEqual(store.get(graphAtom), original);
  }
  const abort = new AbortController();
  abort.abort();
  assert.equal(
    (await call({ nodeFilter: { color: "blue" } }, abort.signal)).code,
    "cancelled",
  );
  assert.deepEqual(store.get(selectionAtom), selection);
}
console.log("WebMCP filtered selection verification passed");

import { installStorageEnvironment } from "@/tests/fixtures/storage-environment";
import { isDeepStrictEqual } from "node:util";
import { createStore } from "jotai/vanilla";

import { indexedEdge } from "../../fixtures/indexed-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  replaceModelCommand,
  updateNodeCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import {
  createGraphPatches,
  prepareGraphPatch,
} from "@/features/graph-editor/core/graph/graph-patch";
import type {
  GraphModel,
  GraphPatch,
} from "@/features/graph-editor/core/graph/model";
import {
  createGraphClipboardPayload,
  createPasteGraphCommand,
} from "@/features/graph-editor/io/clipboard";
import {
  graphClipboardAtom,
  selectionAtom,
} from "@/features/graph-editor/shell/state/editor-atoms";
import {
  copyGraphSelectionAtom,
  cutGraphSelectionAtom,
  pasteGraphClipboardAtom,
} from "@/features/graph-editor/shell/state/editor-shortcut-actions";
import {
  graphAtom,
  graphRevisionAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  historyAtom,
  futureAtom,
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import {
  acceptStorageBaseline,
  flushStoredGraphWrite,
  getStorageSnapshot,
} from "@/features/graph-editor/adapters/browser/stored-graph";
import { createVerification } from "../assertions";
import { horizontalPair } from "@/tests/fixtures/editor-graph";

const { expect, finish } = createVerification("History and clipboard");
const graph: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: horizontalPair(100, ["0", "1"]),
  edges: [{ id: "ab", source: "a", target: "b", label: "edge" }],
};
const nodePatch = {
  nodes: { put: [{ ...graph.nodes[0]!, label: "Changed" }] },
};
const prepared = prepareGraphPatch(graph, nodePatch);
expect(
  prepared.after.edges === graph.edges &&
    prepared.after.settings === graph.settings &&
    prepared.serialized === serializeGraphModel(prepared.after),
  "prepared node patch retains untouched edges and exactly the validated save document",
);
const edgeOnly = prepareGraphPatch(graph, {
  edges: { put: [{ ...graph.edges[0]!, label: "Changed edge" }] },
}).after;
expect(
  edgeOnly.nodes === graph.nodes,
  "edge-only patch preserves node identity",
);
for (const patch of [{}, { settings: { ...graph.settings, directed: true } }]) {
  const result = prepareGraphPatch(graph, patch);
  expect(
    result.after.nodes === graph.nodes && result.after.edges === graph.edges,
    "absent node and edge sections preserve both collection identities",
  );
}
expect(
  isDeepStrictEqual(
    prepareGraphPatch(graph, { nodes: { order: ["b", "a"] } }).after.nodes,
    [graph.nodes[1], graph.nodes[0]],
  ),
  "explicit patch order still reorders IDs",
);
const inserted = { id: "c", label: "C", order: 2, x: 200, y: 0 };
{
  const a = graph.nodes[0]!;
  const b = graph.nodes[1]!;
  const changedA = { ...a, x: -10 };
  const changedB = { ...b, label: "edited" };
  const changedEdge = { ...graph.edges[0]!, weight: "5" };
  const before = { ...graph, nodes: [a, b, inserted] };
  const clone = structuredClone(before);
  expect(
    isDeepStrictEqual(createGraphPatches(before, clone), {
      forward: {},
      backward: {},
    }),
    "Equivalent copies do not create history entries",
  );
  const updated = {
    ...before,
    nodes: [changedA, b, inserted],
    edges: [changedEdge],
  };
  expect(
    isDeepStrictEqual(createGraphPatches(before, updated), {
      forward: { nodes: { put: [changedA] }, edges: { put: [changedEdge] } },
      backward: { nodes: { put: [a] }, edges: { put: graph.edges } },
    }),
    "In-place edits store only changed items in both directions",
  );
  const d = { ...inserted, id: "d", order: 3 };
  const extended = { ...before, nodes: [changedA, b, inserted, d] };
  const append = createGraphPatches(before, extended);
  expect(
    isDeepStrictEqual(append, {
      forward: { nodes: { put: [changedA, d] } },
      backward: { nodes: { put: [a], remove: ["d"] } },
    }) &&
      isDeepStrictEqual(
        prepareGraphPatch(before, append.forward).after,
        extended,
      ) &&
      isDeepStrictEqual(
        prepareGraphPatch(extended, append.backward).after,
        before,
      ),
    "Appending after an edit needs no copy of the ID order in either direction",
  );
  const extraEdges = [
    { id: "ca", source: "c", target: "a" },
    { id: "bc", source: "b", target: "c" },
  ];
  const moreEdges = { ...before, edges: [...before.edges, ...extraEdges] };
  const trim = createGraphPatches(moreEdges, before);
  expect(
    isDeepStrictEqual(trim, {
      forward: { edges: { remove: ["ca", "bc"] } },
      backward: { edges: { put: extraEdges } },
    }) &&
      isDeepStrictEqual(
        prepareGraphPatch(moreEdges, trim.forward).after,
        before,
      ) &&
      isDeepStrictEqual(
        prepareGraphPatch(before, trim.backward).after,
        moreEdges,
      ),
    "Removing trailing edges restores their exact order without retaining other IDs",
  );
  const filtered = { ...before, edges: [before.edges[0]!, extraEdges[1]!] };
  const middle = createGraphPatches(moreEdges, filtered);
  expect(
    isDeepStrictEqual(middle.forward.edges, { remove: ["ca"] }) &&
      isDeepStrictEqual(middle.backward.edges?.order, ["ab", "ca", "bc"]) &&
      isDeepStrictEqual(
        prepareGraphPatch(filtered, middle.backward).after,
        moreEdges,
      ),
    "Only undo needs the ID order to put a removed edge back in the middle",
  );
  const reordered = { ...before, nodes: [changedB, d, changedA] };
  const { forward, backward } = createGraphPatches(before, reordered);
  expect(
    isDeepStrictEqual(forward.nodes, {
      remove: ["c"],
      put: [changedB, d, changedA],
      order: ["b", "d", "a"],
    }) &&
      isDeepStrictEqual(backward.nodes, {
        remove: ["d"],
        put: [a, b, inserted],
        order: ["a", "b", "c"],
      }) &&
      isDeepStrictEqual(prepareGraphPatch(before, forward).after, reordered) &&
      isDeepStrictEqual(prepareGraphPatch(reordered, backward).after, clone) &&
      isDeepStrictEqual(before, clone),
    "Mixed edits, reordering and replacement preserve each direction's item order",
  );
}
{
  const store = createStore();
  store.set(syncExternalGraphAtom, graph);
  store.set(executeCommandAtom, {
    type: "put-graph-elements",
    label: "Nudge node",
    nodes: [inserted],
    edges: [],
  });
  store.set(
    executeCommandAtom,
    {
      type: "move-nodes",
      label: "Nudge node",
      after: { c: { x: 250, y: 0 } },
    },
    { mergeMoves: true },
  );
  store.set(undoAtom);
  expect(
    isDeepStrictEqual(store.get(graphAtom).nodes, [...graph.nodes, inserted]),
    "An appended node is not merged into a later move with the same label",
  );
  store.set(undoAtom);
  expect(
    isDeepStrictEqual(store.get(graphAtom), graph),
    "A second undo removes the appended node",
  );
}
expect(
  isDeepStrictEqual(
    prepareGraphPatch(graph, {
      nodes: { remove: ["a"], put: [inserted], order: ["c", "b"] },
      edges: { remove: ["ab"] },
    }).after.nodes,
    [inserted, graph.nodes[1]],
  ),
  "remove, insert and explicit ordering retain their existing semantics",
);
for (const patch of [
  { nodes: { remove: ["a"] } },
  { nodes: { put: [{ ...graph.nodes[1]!, order: 0 }] } },
  { nodes: { put: [{ ...graph.nodes[0]!, x: Infinity }] } },
  { nodes: { put: [{ ...graph.nodes[0]!, label: "x".repeat(257) }] } },
  { nodes: { order: ["a", "a", "b"] } },
  { edges: { put: [{ id: "a", source: "a", target: "b" }] } },
] satisfies GraphPatch[]) {
  let rejected = false;
  try {
    prepareGraphPatch(graph, patch);
  } catch {
    rejected = true;
  }
  expect(rejected, "prepared patches still reject invalid restored models");
}

const sparse: GraphModel = {
  ...createEmptyGraphModel({ indexBase: 0 }),
  nodes: [1, 3, 7, 9].map((order) => ({
    id: `existing${order}`,
    label: String(order),
    order,
    x: 0,
    y: 0,
  })),
};
const copiedNodes = Array.from({ length: 6 }, (_, order) => ({
  id: `copy${order}`,
  label: order === 2 ? "custom" : String(order + 1),
  order,
  x: order * 12,
  y: order * -4,
}));
const sparsePaste = createPasteGraphCommand(
  sparse,
  {
    nodes: copiedNodes,
    edges: [
      {
        id: "copy-edge",
        source: "copy0",
        target: "copy5",
        weight: "7",
        label: "label",
        color: "blue",
        routing: { bowPx: 20, bowT: 0.4 },
      },
    ],
    indexBase: 1,
  },
  2,
);
if (sparsePaste?.command.type === "put-graph-elements") {
  const { nodes, edges } = sparsePaste.command;
  expect(
    isDeepStrictEqual(
      nodes.map((node) => node.order),
      [0, 2, 4, 5, 6, 8],
    ) &&
      isDeepStrictEqual(
        nodes.map((node) => node.label),
        ["0", "2", "custom", "5", "6", "8"],
      ),
    "sparse paste fills the smallest available orders and retains custom labels",
  );
  expect(
    nodes.every(
      (node, index) =>
        node.x === copiedNodes[index]!.x + 64 &&
        node.y === copiedNodes[index]!.y + 64,
    ) &&
      edges[0]?.source === nodes[0]?.id &&
      edges[0]?.target === nodes[5]?.id &&
      edges[0]?.weight === "7" &&
      edges[0]?.label === "label" &&
      edges[0]?.color === "blue" &&
      isDeepStrictEqual(edges[0]?.routing, { bowPx: 20, bowT: 0.4 }) &&
      isDeepStrictEqual(
        sparsePaste.selection.nodeIds,
        nodes.map((node) => node.id),
      ),
    "paste retains offsets, endpoint remapping, edge attributes and selection",
  );
} else expect(false, "sparse clipboard payload produces a paste command");
const dense: GraphModel = {
  ...createEmptyGraphModel({ indexBase: 1 }),
  nodes: Array.from({ length: 500 }, (_, order) => ({
    id: `dense${order}`,
    label: String(order + 1),
    order,
    x: 0,
    y: 0,
  })),
};
const densePaste = createPasteGraphCommand(
  dense,
  { nodes: dense.nodes, edges: [], indexBase: 1 },
  1,
);
expect(
  densePaste?.command.type === "put-graph-elements" &&
    densePaste.command.nodes.length === 500 &&
    densePaste.command.nodes.every(
      (node, index) =>
        node.order === 500 + index && node.label === String(501 + index),
    ),
  "dense paste assigns the next 500 orders and standard labels without changing output",
);

verifyMixedClipboard();
verifyHistoryBudgets();

let raw: string | null = serializeGraphModel(graph);
let writes = 0;
let blocked = false;
let release: (() => void) | undefined;
const { restore } = installStorageEnvironment(
  {
    localStorage: {
      getItem: () => raw,
      setItem: (_key: string, next: string) => {
        raw = next;
        writes += 1;
      },
    },
  },
  async (_name: string, callback: () => void) => {
    if (blocked)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    callback();
  },
);
try {
  acceptStorageBaseline(raw);
  const store = createStore();
  store.set(syncExternalGraphAtom, graph);
  store.set(executeCommandAtom, updateNodeCommand("a", { label: "Edited" }));
  const edited = store.get(graphAtom);
  const revision = store.get(graphRevisionAtom);
  blocked = true;
  const staleWrite = flushStoredGraphWrite();
  store.set(undoAtom);
  expect(
    store.get(graphAtom).edges === graph.edges &&
      store.get(graphRevisionAtom) === revision - 1 &&
      isDeepStrictEqual(store.get(graphAtom), graph),
    "undo preserves untouched edges and restores graph and revision",
  );
  blocked = false;
  release!();
  await staleWrite;
  expect(
    writes === 0 && getStorageSnapshot().status === "pending",
    "queued write for superseded edit cannot overwrite an undo",
  );
  await flushStoredGraphWrite();
  expect(
    writes === 1 && raw === serializeGraphModel(graph),
    "undo saves its complete validated document",
  );
  store.set(redoAtom);
  expect(
    store.get(graphRevisionAtom) === revision &&
      isDeepStrictEqual(store.get(graphAtom), edited),
    "redo restores graph and revision",
  );
  await flushStoredGraphWrite();
  expect(
    writes === 2 && raw === serializeGraphModel(edited),
    "redo saves its complete validated document",
  );
  store.set(undoAtom);
  const external = serializeGraphModel({
    ...graph,
    settings: { ...graph.settings, directed: true },
  });
  raw = external;
  await flushStoredGraphWrite();
  expect(
    writes === 2 &&
      raw === external &&
      getStorageSnapshot().status === "conflict",
    "undo still respects a newer external storage document",
  );
} finally {
  restore();
}
finish();

function verifyMixedClipboard() {
  const original: GraphModel = {
    ...createEmptyGraphModel({ directed: true, weighted: true }),
    nodes: ["a", "b", "c", "d"].map((id, order) => ({
      id,
      label: String(order),
      order,
      x: order * 100,
      y: 0,
    })),
    edges: [
      { id: "ab", source: "a", target: "b", weight: "2" },
      {
        id: "bc",
        source: "b",
        target: "c",
        weight: "3",
        label: "boundary",
        color: "blue",
        routing: { bowPx: 40, bowT: 0.3 },
      },
      { id: "ca", source: "c", target: "a", weight: "4" },
      { id: "cd", source: "c", target: "d", weight: "5" },
    ],
  };
  const selection = { nodeIds: ["a", "b"], edgeIds: ["ab", "bc", "ca", "cd"] };
  const payload = createGraphClipboardPayload(original, selection);
  expect(
    payload !== null && isDeepStrictEqual(payload.edges, original.edges),
    "mixed copy retains explicit boundary and independent edges exactly once alongside internal edges",
  );
  expect(
    createGraphClipboardPayload(original, { nodeIds: ["a", "b"], edgeIds: [] })
      ?.edges.map((edge) => edge.id)
      .join(",") === "ab",
    "node-only copy still includes internal edges without adding unselected boundary edges",
  );

  for (const action of ["copy", "cut"] as const) {
    const store = createStore();
    store.set(syncExternalGraphAtom, original);
    store.set(selectionAtom, selection);
    expect(
      store.set(
        action === "cut" ? cutGraphSelectionAtom : copyGraphSelectionAtom,
      ),
      `${action} handles a mixed selection`,
    );
    expect(
      isDeepStrictEqual(store.get(graphClipboardAtom), payload),
      `${action} uses the complete mixed clipboard payload`,
    );
    const beforePaste = store.get(graphAtom);
    expect(store.set(pasteGraphClipboardAtom), `${action} selection can paste`);
    const pasted = store.get(graphAtom);
    const pastedSelection = store.get(selectionAtom);
    const [a, b] = pastedSelection.nodeIds;
    const edges = pasted.edges.filter((edge) =>
      pastedSelection.edgeIds.includes(edge.id),
    );
    expect(
      a !== undefined &&
        b !== undefined &&
        a !== "a" &&
        b !== "b" &&
        isDeepStrictEqual(
          edges.map((edge) => [edge.source, edge.target, edge.weight]),
          [
            [a, b, "2"],
            [b, "c", "3"],
            ["c", a, "4"],
            ["c", "d", "5"],
          ],
        ),
      `${action}/paste maps copied endpoints and retains both directions of boundary and independent edges`,
    );
    expect(
      edges[1]?.label === "boundary" &&
        edges[1]?.color === "blue" &&
        isDeepStrictEqual(edges[1]?.routing, { bowPx: 40, bowT: 0.3 }) &&
        store.get(historyAtom).length === (action === "cut" ? 2 : 1),
      `${action}/paste retains edge attributes and one history entry per edit`,
    );
    store.set(undoAtom);
    expect(
      isDeepStrictEqual(store.get(graphAtom), beforePaste),
      `${action}/paste undo restores its exact prior state`,
    );
    if (action === "cut") {
      store.set(undoAtom);
      expect(
        isDeepStrictEqual(store.get(graphAtom), original),
        "cut undo restores every selected node and edge",
      );
      store.set(redoAtom);
      expect(
        isDeepStrictEqual(store.get(graphAtom), beforePaste),
        "cut redo repeats the complete deletion",
      );
    }
    store.set(redoAtom);
    expect(
      isDeepStrictEqual(store.get(graphAtom), pasted),
      `${action}/paste redo restores all cloned IDs and edges`,
    );
  }

  const edgePayload = createGraphClipboardPayload(original, {
    nodeIds: [],
    edgeIds: ["bc"],
  });
  const edgePaste =
    edgePayload && createPasteGraphCommand(original, edgePayload, 1);
  expect(
    edgePaste?.command.type === "put-graph-elements" &&
      edgePaste.command.nodes.length === 0 &&
      edgePaste.command.edges[0]?.source === "b" &&
      edgePaste.command.edges[0]?.target === "c",
    "edge-only paste still references the existing endpoints",
  );
  if (edgePayload) {
    expect(
      createPasteGraphCommand(createEmptyGraphModel(), edgePayload, 1) === null,
      "edge-only paste cannot create an edge without existing endpoints",
    );
    expect(
      createPasteGraphCommand(
        {
          ...original,
          settings: { ...original.settings, allowMultiEdges: false },
        },
        edgePayload,
        1,
      ) === null,
      "edge-only paste continues to respect the parallel-edge constraint",
    );
  }
  if (payload) {
    const missingEndpoint = createPasteGraphCommand(
      {
        ...original,
        nodes: original.nodes.filter((node) => node.id !== "d"),
        edges: original.edges.filter((edge) => edge.id !== "cd"),
      },
      payload,
      1,
    );
    expect(
      missingEndpoint?.command.type === "put-graph-elements" &&
        missingEndpoint.command.nodes.length === 2 &&
        missingEndpoint.command.edges.length === 3 &&
        missingEndpoint.command.edges.every((edge) => edge.target !== "d"),
      "mixed paste preserves valid copied and existing endpoints while skipping an edge whose unselected endpoint disappeared",
    );
  }
}

function verifyHistoryBudgets() {
  const smallStore = createStore();
  smallStore.set(syncExternalGraphAtom, graph);
  for (let edit = 1; edit <= 160; edit += 1)
    smallStore.set(executeCommandAtom, updateNodeCommand("a", { x: edit }));
  expect(
    smallStore.get(historyAtom).length === 150,
    "small edits retain all 150 undo entries",
  );
  for (let edit = 0; edit < 150; edit += 1) smallStore.set(undoAtom);
  expect(
    smallStore.get(graphAtom).nodes[0]?.x === 10 &&
      smallStore.get(futureAtom).length === 150,
    "the count budget drops only the ten oldest small edits",
  );
  for (let edit = 0; edit < 150; edit += 1) smallStore.set(redoAtom);
  expect(
    smallStore.get(graphAtom).nodes[0]?.x === 160,
    "all retained small edits can be redone",
  );

  const largeStore = createStore();
  const snapshots: GraphModel[] = [];
  for (let version = 0; version < 12; version += 1) {
    const model: GraphModel = {
      ...createEmptyGraphModel({ weighted: true, weightKind: "string" }),
      nodes: Array.from({ length: 1000 }, (_, order) => ({
        id: `n${order}`,
        label: `${version}:${order}:`.padEnd(256, "n"),
        order,
        x: order,
        y: version,
      })),
      edges: Array.from({ length: 5000 }, (_, index) => ({
        ...indexedEdge(index, index % 1000, (index * 7 + 1) % 1000),
        weight: `${version}:${index}:`.padEnd(256, "w"),
      })),
    };
    snapshots.push(model);
    const result = largeStore.set(
      executeCommandAtom,
      replaceModelCommand(model),
    );
    expect(
      result.status === "applied",
      "near-limit JSON replacements remain valid commands",
    );
  }
  const retained = largeStore.get(historyAtom).length;
  expect(
    retained >= 1 && retained < snapshots.length,
    "the memory budget prunes old large replacements before 150 entries",
  );
  for (let edit = 0; edit < retained; edit += 1) largeStore.set(undoAtom);
  expect(
    isDeepStrictEqual(
      largeStore.get(graphAtom),
      snapshots[snapshots.length - retained - 1],
    ),
    "large-history eviction leaves an exact contiguous undo sequence",
  );
  for (let edit = 0; edit < retained; edit += 1) largeStore.set(redoAtom);
  expect(
    isDeepStrictEqual(largeStore.get(graphAtom), snapshots.at(-1)) &&
      largeStore.get(historyAtom).length === retained,
    "redo retains the same large-operation budget and final document",
  );
  largeStore.set(undoAtom);
  largeStore.set(executeCommandAtom, updateNodeCommand("n0", { x: -1 }));
  expect(
    largeStore.get(futureAtom).length === 0,
    "a new edit discards the pruned branch's redo documents",
  );
  largeStore.set(historyAtom, []);
  largeStore.set(futureAtom, []);
  for (let edit = 1; edit <= 160; edit += 1)
    largeStore.set(executeCommandAtom, updateNodeCommand("n0", { x: edit }));
  expect(
    largeStore.get(historyAtom).length === 150,
    "small node edits keep 150 entries even in a near-limit graph because unchanged edges are not charged again",
  );
  for (let edit = 0; edit < 150; edit += 1) largeStore.set(undoAtom);
  expect(
    largeStore.get(graphAtom).nodes[0]?.x === 10 &&
      largeStore.get(graphAtom).edges.length === 5000,
    "the retained small edits in a large graph remain exactly undoable",
  );
}

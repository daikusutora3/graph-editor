import { createStore } from "jotai/vanilla";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  addNodeCommand,
  updateSettingsCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import { selectionForTarget } from "@/features/graph-editor/shell/state/editor-selection";
import { reverseAllDirectedEdgesAtom } from "@/features/graph-editor/shell/state/editor-actions";
import { nudgeSelectedNodesAtom } from "@/features/graph-editor/shell/state/editor-shortcut-actions";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
  graphChangeCountAtom,
  graphRevisionAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  futureAtom,
  historyAtom,
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { createVerification } from "../assertions";
import { createEditorGraph } from "@/tests/fixtures/editor-graph";

const { expect, finish } = createVerification("Editor actions and history");

verifyCanvasSelectionActions();
verifyHistoryActions();
verifyIndexBaseRelabeling();
verifyReverseAllDirectedEdgesAction();
verifyGraphChangeCount();

function verifyCanvasSelectionActions() {
  expect(
    JSON.stringify(
      selectionForTarget(
        { kind: "node", nodeId: "b" },
        { nodeIds: ["a"], edgeIds: ["ab"] },
        "replace",
      ),
    ) === JSON.stringify({ nodeIds: ["b"], edgeIds: [] }),
    "plain node click should replace the current selection",
  );
  expect(
    JSON.stringify(
      selectionForTarget(
        { kind: "node", nodeId: "b" },
        { nodeIds: ["a"], edgeIds: ["ab"] },
        "toggle",
      ),
    ) === JSON.stringify({ nodeIds: ["a", "b"], edgeIds: ["ab"] }),
    "Shift+node click should add the node and preserve edge selection",
  );
  expect(
    JSON.stringify(
      selectionForTarget(
        { kind: "node", nodeId: "b" },
        { nodeIds: ["a", "b"], edgeIds: ["ab"] },
        "toggle",
      ),
    ) === JSON.stringify({ nodeIds: ["a"], edgeIds: ["ab"] }),
    "Shift+node click should toggle an already selected node off",
  );
  expect(
    JSON.stringify(
      selectionForTarget(
        { kind: "edge", edgeId: "bc" },
        { nodeIds: ["a"], edgeIds: ["ab"] },
        "replace",
      ),
    ) === JSON.stringify({ nodeIds: [], edgeIds: ["bc"] }),
    "plain edge click should replace the current selection",
  );
  expect(
    JSON.stringify(
      selectionForTarget(
        { kind: "edge", edgeId: "bc" },
        { nodeIds: ["a"], edgeIds: ["ab"] },
        "toggle",
      ),
    ) === JSON.stringify({ nodeIds: ["a"], edgeIds: ["ab", "bc"] }),
    "Shift+edge click should add the edge and preserve node selection",
  );
}

function verifyHistoryActions() {
  const historyStore = createStore();
  historyStore.set(syncExternalGraphAtom, createEditorGraph());
  historyStore.set(
    executeCommandAtom,
    addNodeCommand({ id: "c", x: 240, y: 0 }),
  );

  expect(
    historyStore.get(graphAtom).nodes.some((node) => node.id === "c"),
    "command should apply the forward graph change",
  );
  expect(
    historyStore.get(historyAtom).length === 1,
    "command should append one history entry",
  );

  historyStore.set(undoAtom);
  expect(
    !historyStore.get(graphAtom).nodes.some((node) => node.id === "c") &&
      historyStore.get(historyAtom).length === 0 &&
      historyStore.get(futureAtom).length === 1,
    "undo should apply the backward patch and move the entry to future",
  );

  historyStore.set(redoAtom);
  expect(
    historyStore.get(graphAtom).nodes.some((node) => node.id === "c") &&
      historyStore.get(historyAtom).length === 1 &&
      historyStore.get(futureAtom).length === 0,
    "redo should reapply the forward patch and restore history",
  );

  const staleUndoStore = createStore();
  staleUndoStore.set(syncExternalGraphAtom, createEditorGraph());
  staleUndoStore.set(
    executeCommandAtom,
    addNodeCommand({ id: "external-stale", x: 240, y: 0 }),
  );
  staleUndoStore.set(syncExternalGraphAtom, createEmptyGraphModel());
  staleUndoStore.set(undoAtom);

  expect(
    staleUndoStore.get(graphAtom).nodes.length === 0 &&
      staleUndoStore.get(historyAtom).length === 0 &&
      staleUndoStore.get(futureAtom).length === 0,
    "undo after external sync should clear stale history without replaying patches",
  );

  const staleRedoStore = createStore();
  staleRedoStore.set(syncExternalGraphAtom, createEditorGraph());
  staleRedoStore.set(
    executeCommandAtom,
    addNodeCommand({ id: "redo-stale", x: 240, y: 0 }),
  );
  staleRedoStore.set(undoAtom);
  staleRedoStore.set(syncExternalGraphAtom, createEmptyGraphModel());
  staleRedoStore.set(redoAtom);

  expect(
    staleRedoStore.get(graphAtom).nodes.length === 0 &&
      staleRedoStore.get(historyAtom).length === 0 &&
      staleRedoStore.get(futureAtom).length === 0,
    "redo after external sync should clear stale future without replaying patches",
  );

  const cappedHistoryStore = createStore();
  cappedHistoryStore.set(syncExternalGraphAtom, createEmptyGraphModel());
  for (let index = 0; index < 151; index += 1) {
    cappedHistoryStore.set(
      executeCommandAtom,
      addNodeCommand({ id: `n${index}`, x: index, y: 0 }),
    );
  }

  expect(
    cappedHistoryStore.get(historyAtom).length === 150,
    "history should keep the latest 150 entries",
  );
}

function verifyIndexBaseRelabeling() {
  const indexStore = createStore();
  indexStore.set(syncExternalGraphAtom, {
    ...createEditorGraph(),
    settings: {
      ...createEditorGraph().settings,
      indexBase: 0,
    },
    nodes: [
      { id: "a", label: "0", order: 0, x: 0, y: 0 },
      { id: "b", label: "2", order: 1, x: 120, y: 0 },
      { id: "c", label: "1", order: 2, x: 240, y: 0 },
      { id: "name", label: "root", order: 3, x: 360, y: 0 },
    ],
    edges: [],
  });

  indexStore.set(executeCommandAtom, updateSettingsCommand({ indexBase: 1 }));

  expect(
    indexStore
      .get(graphAtom)
      .nodes.map((node) => node.label)
      .join(",") === "1,3,2,root",
    "index-base changes should shift numeric labels and preserve non-numeric labels",
  );

  indexStore.set(executeCommandAtom, updateSettingsCommand({ indexBase: 0 }));

  expect(
    indexStore
      .get(graphAtom)
      .nodes.map((node) => node.label)
      .join(",") === "0,2,1,root",
    "index-base changes should round-trip manually reordered numeric labels",
  );
}

function verifyReverseAllDirectedEdgesAction() {
  const reverseStore = createStore();
  reverseStore.set(syncExternalGraphAtom, {
    ...createEditorGraph(),
    nodes: [
      ...createEditorGraph().nodes,
      { id: "c", label: "C", order: 2, x: 240, y: 0 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b" },
      { id: "bc", source: "b", target: "c" },
      { id: "cc", source: "c", target: "c" },
    ],
  });

  expect(
    reverseStore.set(reverseAllDirectedEdgesAtom) === true,
    "reverse-all action should run for directed non-loop edges",
  );
  expect(
    reverseStore
      .get(graphAtom)
      .edges.map((edge) => `${edge.id}:${edge.source}->${edge.target}`)
      .join(",") === "ab:b->a,bc:c->b,cc:c->c",
    "reverse-all action should reverse directed edges and leave self-loops unchanged",
  );

  const undirectedStore = createStore();
  undirectedStore.set(syncExternalGraphAtom, {
    ...createEditorGraph(),
    settings: { ...createEditorGraph().settings, directed: false },
  });

  expect(
    undirectedStore.set(reverseAllDirectedEdgesAtom) === false,
    "reverse-all action should be disabled for undirected graphs",
  );
}

function verifyGraphChangeCount() {
  const localStore = createStore();
  localStore.set(syncExternalGraphAtom, createEditorGraph());
  localStore.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
  const seen = new Set([localStore.get(graphChangeCountAtom)]);
  const change = (action: () => void, name: string) => {
    action();
    const count = localStore.get(graphChangeCountAtom);
    expect(!seen.has(count), `${name} should give the graph a new number`);
    seen.add(count);
  };

  change(
    () => localStore.set(nudgeSelectedNodesAtom, { dx: 1, dy: 0 }),
    "an edit",
  );
  const revision = localStore.get(graphRevisionAtom);
  change(() => localStore.set(undoAtom), "undo");
  change(
    () => localStore.set(nudgeSelectedNodesAtom, { dx: 0, dy: 1 }),
    "a different edit after undo",
  );
  expect(
    localStore.get(graphRevisionAtom) === revision,
    "revisions are reused, so they cannot identify a PNG preview",
  );
  change(
    () => localStore.set(syncExternalGraphAtom, createEditorGraph()),
    "a tab sync",
  );
}

finish();

import { createStore } from "jotai/vanilla";

import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  replaceModelCommand,
  updateNodeCommand,
  updateSettingsCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import {
  filePanelGraphAtom,
  edgeDraftSourceLabelAtom,
  hasSelectionAtom,
  inactiveGraphRevisionAtom,
} from "@/features/graph-editor/shell/state/chrome-atoms";
import {
  edgeDraftAtom,
  editorPanelAtom,
  editorPanelOpenAtom,
  selectionAtom,
} from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
  graphChangeCountAtom,
  graphHasEdgesAtom,
  graphHasNodesAtom,
  graphIsEmptyAtom,
  graphRevisionAtom,
  graphSettingsAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  canRedoAtom,
  canUndoAtom,
  executeCommandAtom,
  futureAtom,
  historyAtom,
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { createVerification } from "../assertions";
import { horizontalPair } from "../../fixtures/editor-graph";

const { expect, finish } = createVerification("Chrome subscriptions");
const store = createStore();
const idleFileGraph = filePanelGraphAtom(null);
const updates = {
  graph: 0,
  revision: 0,
  change: 0,
  history: 0,
  future: 0,
  chrome: 0,
  inactiveRevision: 0,
  settings: 0,
  undo: 0,
  redo: 0,
  hasNodes: 0,
  hasEdges: 0,
  empty: 0,
  source: 0,
  selection: 0,
};
const unsubscribers = [
  store.sub(graphAtom, () => updates.graph++),
  store.sub(graphRevisionAtom, () => updates.revision++),
  store.sub(graphChangeCountAtom, () => updates.change++),
  store.sub(historyAtom, () => updates.history++),
  store.sub(futureAtom, () => updates.future++),
  store.sub(idleFileGraph, () => updates.chrome++),
  store.sub(inactiveGraphRevisionAtom, () => updates.inactiveRevision++),
  store.sub(graphSettingsAtom, () => updates.settings++),
  store.sub(canUndoAtom, () => updates.undo++),
  store.sub(canRedoAtom, () => updates.redo++),
  store.sub(graphHasNodesAtom, () => updates.hasNodes++),
  store.sub(graphHasEdgesAtom, () => updates.hasEdges++),
  store.sub(graphIsEmptyAtom, () => updates.empty++),
  store.sub(edgeDraftSourceLabelAtom, () => updates.source++),
  store.sub(hasSelectionAtom, () => updates.selection++),
];

const model = {
  ...createEmptyGraphModel(),
  nodes: horizontalPair(100),
  edges: [{ id: "ab", source: "a", target: "b" }],
};
store.set(executeCommandAtom, replaceModelCommand(model));
for (const key of Object.keys(updates) as (keyof typeof updates)[]) {
  updates[key] = 0;
}

for (let index = 0; index < 100; index++) {
  const result = store.set(
    executeCommandAtom,
    updateNodeCommand("a", { x: index + 1 }),
  );
  expect(result.status === "applied", "move command applies");
}
expect(
  updates.graph === 100 &&
    updates.revision === 100 &&
    updates.change === 100 &&
    updates.history === 100 &&
    updates.future === 100,
  "eager subscriptions notify for every edit in the comparison workload",
);
expect(
  Object.entries(updates)
    .filter(
      ([key]) =>
        !["graph", "revision", "change", "history", "future"].includes(key),
    )
    .every(([, count]) => count === 0),
  "idle chrome, starter, screenshot, and hints receive no irrelevant edit notifications",
);
console.log(`100 moves: ${JSON.stringify(updates)}`);

for (const panel of [
  "app",
  "starter",
  "shortcuts",
  "layouts",
  "settings",
  "menu",
] as const) {
  expect(
    store.get(filePanelGraphAtom(panel)) === null,
    `hidden export and PNG panels ignore edits while ${panel} is open`,
  );
}
for (const panel of ["export", "png"] as const) {
  const panelGraph = filePanelGraphAtom(panel);
  let panelUpdates = 0;
  const unsubscribe = store.sub(panelGraph, () => panelUpdates++);
  store.set(executeCommandAtom, updateNodeCommand("a", { label: panel }));
  expect(panelUpdates === 1, `${panel} panel receives graph changes`);
  expect(
    store.get(panelGraph) === store.get(graphAtom),
    `${panel} panel reads the latest graph when opened or closing`,
  );
  unsubscribe();
}

store.set(executeCommandAtom, updateSettingsCommand({ weighted: true }));
expect(updates.settings === 1, "starter options receive setting changes");
expect(store.get(canUndoAtom), "undo becomes available after edits");
store.set(undoAtom);
expect(store.get(canRedoAtom), "redo becomes available after undo");
store.set(redoAtom);
expect(!store.get(canRedoAtom), "redo becomes unavailable after redo");

store.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
store.set(selectionAtom, { nodeIds: ["b"], edgeIds: [] });
expect(updates.selection === 1, "hints subscribe to selection existence");
store.set(selectionAtom, { nodeIds: [], edgeIds: [] });
expect(updates.selection === 2, "hints detect cleared selection");

store.set(edgeDraftAtom, "a");
expect(
  store.get(edgeDraftSourceLabelAtom) === "png",
  "edge hints show the current source label",
);
const labelBeforeMove = store.get(edgeDraftSourceLabelAtom);
const sourceUpdates = updates.source;
store.set(syncExternalGraphAtom, {
  ...store.get(graphAtom),
  nodes: store.get(graphAtom).nodes.map((node) => ({ ...node, x: node.x + 1 })),
});
expect(
  updates.source === sourceUpdates &&
    store.get(edgeDraftSourceLabelAtom) === labelBeforeMove,
  "edge hints ignore source position changes",
);
store.set(syncExternalGraphAtom, {
  ...store.get(graphAtom),
  nodes: store
    .get(graphAtom)
    .nodes.map((node) => (node.id === "a" ? { ...node, label: "" } : node)),
});
expect(
  store.get(edgeDraftSourceLabelAtom) === "",
  "an empty source label still denotes an existing source",
);
store.set(edgeDraftAtom, "missing");
expect(
  store.get(edgeDraftSourceLabelAtom) === null,
  "missing source nodes are absent",
);

store.set(executeCommandAtom, replaceModelCommand(createEmptyGraphModel()));
expect(
  store.get(idleFileGraph) === null && store.get(graphIsEmptyAtom),
  "clearing shows the empty state without activating the export panel",
);
store.set(executeCommandAtom, updateSettingsCommand({ directed: true }));
expect(
  store.get(graphSettingsAtom).directed && store.get(idleFileGraph) === null,
  "empty state samples receive current settings without a full graph subscription",
);
const panelChanges: boolean[] = [];
const stopPanel = store.sub(editorPanelOpenAtom, () =>
  panelChanges.push(store.get(editorPanelOpenAtom)),
);
store.set(editorPanelAtom, "layouts");
store.set(editorPanelAtom, "settings");
store.set(editorPanelAtom, null);
expect(
  panelChanges.length === 2 && panelChanges[0] && !panelChanges[1],
  "the canvas sees panels open and close but ignores switches between panels",
);
stopPanel();
for (const unsubscribe of unsubscribers) unsubscribe();
finish();

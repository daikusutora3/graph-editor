import { createStore } from "jotai/vanilla";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphColor } from "@/features/graph-editor/core/graph/model";
import {
  copyGraphSelectionAtom,
  cutGraphSelectionAtom,
  cycleSelectionColorAtom,
  nudgeSelectedNodesAtom,
  pasteGraphClipboardAtom,
  selectAllGraphAtom,
} from "@/features/graph-editor/shell/state/editor-shortcut-actions";
import {
  edgeDraftAtom,
  editorModeAtom,
  graphClipboardAtom,
  graphPasteCountAtom,
  selectionAtom,
} from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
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

const { expect, finish } = createVerification("Shortcut actions");

verifyShortcutActions();

function verifyShortcutActions() {
  const shortcutStore = createStore();

  shortcutStore.set(syncExternalGraphAtom, createEditorGraph());
  shortcutStore.set(editorModeAtom, "edge");
  shortcutStore.set(edgeDraftAtom, "a");
  shortcutStore.set(selectAllGraphAtom);

  expect(
    shortcutStore.get(editorModeAtom) === "select",
    "select-all action should restore select mode",
  );
  expect(
    shortcutStore.get(selectionAtom).nodeIds.join(",") === "a,b" &&
      shortcutStore.get(selectionAtom).edgeIds.join(",") === "ab",
    "select-all action should select all graph elements",
  );
  expect(
    shortcutStore.get(edgeDraftAtom) == null,
    "select-all action should clear edge draft",
  );

  shortcutStore.set(selectionAtom, { nodeIds: [], edgeIds: [] });
  shortcutStore.set(graphPasteCountAtom, 7);
  expect(
    shortcutStore.set(copyGraphSelectionAtom) === false,
    "copy action should return false when selection is empty",
  );
  expect(
    shortcutStore.get(graphPasteCountAtom) === 7,
    "empty copy should not reset paste count",
  );

  shortcutStore.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
  expect(
    shortcutStore.set(copyGraphSelectionAtom) === true,
    "copy action should return true when selection has graph content",
  );
  expect(
    shortcutStore.get(graphClipboardAtom)?.nodes.length === 1,
    "copy action should store selected nodes",
  );
  expect(
    shortcutStore.get(graphPasteCountAtom) === 0,
    "copy action should reset paste count",
  );

  expect(
    shortcutStore.set(pasteGraphClipboardAtom) === true,
    "paste action should return true when clipboard can paste",
  );
  expect(
    shortcutStore.get(graphAtom).nodes.length === 3 &&
      shortcutStore.get(selectionAtom).nodeIds.length === 1 &&
      shortcutStore.get(graphPasteCountAtom) === 1,
    "paste action should add graph elements, select them, and increment paste count",
  );

  const pastedNode = shortcutStore.get(graphAtom).nodes.at(-1);
  expect(
    pastedNode?.x === 32 && pastedNode.y === 32,
    "first paste should offset copied nodes by 32px",
  );

  expect(
    shortcutStore.set(pasteGraphClipboardAtom) === true &&
      shortcutStore.get(graphPasteCountAtom) === 2,
    "second paste should increment paste count again",
  );
  expect(
    shortcutStore.get(graphAtom).nodes.at(-1)?.x === 64,
    "second paste should use the next paste offset",
  );

  const invalidPasteStore = createStore();
  invalidPasteStore.set(syncExternalGraphAtom, createEditorGraph());
  invalidPasteStore.set(selectionAtom, { nodeIds: [], edgeIds: ["ab"] });
  expect(
    invalidPasteStore.set(copyGraphSelectionAtom) === true,
    "edge-only copy should return true when the selected edge exists",
  );
  invalidPasteStore.set(
    syncExternalGraphAtom,
    createEmptyGraphModel({ directed: true }),
  );
  expect(
    invalidPasteStore.set(pasteGraphClipboardAtom) === true,
    "paste should consume the shortcut when clipboard exists but cannot create elements",
  );
  expect(
    invalidPasteStore.get(graphAtom).nodes.length === 0 &&
      invalidPasteStore.get(graphAtom).edges.length === 0 &&
      invalidPasteStore.get(graphPasteCountAtom) === 0,
    "invalid paste should leave graph and paste count unchanged",
  );

  shortcutStore.set(selectionAtom, { nodeIds: ["a"], edgeIds: ["ab"] });
  const historyBeforeColor = shortcutStore.get(historyAtom).length;
  const graphBeforeColor = JSON.stringify(shortcutStore.get(graphAtom));
  expect(
    shortcutStore.set(cycleSelectionColorAtom) === true,
    "color cycle should return true with a selection",
  );
  expect(
    shortcutStore.get(graphAtom).nodes.find((node) => node.id === "a")
      ?.color === "white",
    "color cycle should update selected node color",
  );
  expect(
    shortcutStore.get(graphAtom).edges.find((edge) => edge.id === "ab")
      ?.color === "black",
    "color cycle should update selected edge color",
  );
  expect(
    shortcutStore.get(historyAtom).length === historyBeforeColor + 1,
    "one color shortcut should create one atomic node-and-edge history operation",
  );
  const graphAfterColor = JSON.stringify(shortcutStore.get(graphAtom));
  shortcutStore.set(undoAtom);
  expect(
    JSON.stringify(shortcutStore.get(graphAtom)) === graphBeforeColor,
    "one Undo restores both colors and leaves unselected elements unchanged",
  );
  shortcutStore.set(redoAtom);
  expect(
    JSON.stringify(shortcutStore.get(graphAtom)) === graphAfterColor,
    "one Redo restores the complete mixed-selection color operation",
  );
  const graphBeforeRejectedColor = shortcutStore.get(graphAtom);
  const historyBeforeRejectedColor = shortcutStore.get(historyAtom);
  const futureBeforeRejectedColor = shortcutStore.get(futureAtom);
  const rejectedColor = shortcutStore.set(executeCommandAtom, {
    type: "set-selection-colors",
    nodeIds: ["a"],
    nodeColor: "red",
    edgeIds: ["ab"],
    edgeColor: "unsupported" as GraphColor,
  });
  expect(
    rejectedColor.status === "rejected" &&
      shortcutStore.get(graphAtom) === graphBeforeRejectedColor &&
      shortcutStore.get(historyAtom) === historyBeforeRejectedColor &&
      shortcutStore.get(futureAtom) === futureBeforeRejectedColor,
    "a rejected mixed-color operation leaves both element kinds and history unchanged",
  );

  shortcutStore.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
  expect(
    shortcutStore.set(nudgeSelectedNodesAtom, { dx: 10, dy: -1 }) === true,
    "nudge should return true with selected nodes",
  );
  expect(
    shortcutStore.get(graphAtom).nodes.find((node) => node.id === "a")?.x ===
      10,
    "nudge should move selected nodes",
  );

  shortcutStore.set(selectionAtom, { nodeIds: ["a", "b"], edgeIds: [] });
  expect(
    shortcutStore.set(nudgeSelectedNodesAtom, { dx: 5, dy: 5 }) === true,
    "nudge should return true with multiple selected nodes",
  );
  expect(
    shortcutStore.get(graphAtom).nodes.find((node) => node.id === "a")?.x ===
      15 &&
      shortcutStore.get(graphAtom).nodes.find((node) => node.id === "b")?.x ===
        125,
    "nudge should move all selected nodes",
  );

  expect(
    shortcutStore.set(cycleSelectionColorAtom) === true,
    "color cycle should return true with multiple selected nodes",
  );
  expect(
    shortcutStore
      .get(graphAtom)
      .nodes.filter((node) => node.id === "a" || node.id === "b")
      .every((node) => node.color === "black"),
    "color cycle should update all selected nodes",
  );

  const cutStore = createStore();
  cutStore.set(syncExternalGraphAtom, createEditorGraph());
  cutStore.set(selectionAtom, { nodeIds: ["b"], edgeIds: [] });
  expect(
    cutStore.set(cutGraphSelectionAtom) === true,
    "cut should return true with selected graph content",
  );
  expect(
    cutStore
      .get(graphAtom)
      .nodes.map((node) => node.id)
      .join(",") === "a" && cutStore.get(graphAtom).edges.length === 0,
    "cut should copy then delete selected graph content",
  );

  const emptyStore = createStore();
  emptyStore.set(syncExternalGraphAtom, createEditorGraph());
  expect(
    emptyStore.set(pasteGraphClipboardAtom) === false,
    "paste should return false when clipboard is empty",
  );
  expect(
    emptyStore.set(cycleSelectionColorAtom) === false,
    "color cycle should return false with an empty selection",
  );
  expect(
    emptyStore.set(nudgeSelectedNodesAtom, { dx: 1, dy: 0 }) === false,
    "nudge should return false with an empty selection",
  );
  emptyStore.set(selectionAtom, { nodeIds: ["missing"], edgeIds: [] });
  const historyBeforeStaleNudge = emptyStore.get(historyAtom).length;
  expect(
    emptyStore.set(nudgeSelectedNodesAtom, { dx: 1, dy: 0 }) === true,
    "nudge should consume the shortcut when selection contains stale node ids",
  );
  expect(
    emptyStore.get(historyAtom).length === historyBeforeStaleNudge,
    "stale nudge should not create history",
  );

  const sparseNudgeStore = createStore();
  sparseNudgeStore.set(syncExternalGraphAtom, createEditorGraph());
  sparseNudgeStore.set(selectionAtom, {
    nodeIds: ["missing", "b", "b"],
    edgeIds: ["ab"],
  });
  sparseNudgeStore.set(nudgeSelectedNodesAtom, { dx: 5, dy: -2 });
  const nudgedGraph = sparseNudgeStore.get(graphAtom);
  expect(
    nudgedGraph.nodes[0]?.x === 0 &&
      nudgedGraph.nodes[0]?.y === 0 &&
      nudgedGraph.nodes[1]?.x === 125 &&
      nudgedGraph.nodes[1]?.y === -2 &&
      sparseNudgeStore.get(historyAtom).length === 1,
    "nudge should move only existing selected nodes once despite stale or duplicate ids",
  );
  sparseNudgeStore.set(undoAtom);
  expect(
    sparseNudgeStore.get(graphAtom).nodes[1]?.x === 120 &&
      sparseNudgeStore.get(graphAtom).nodes[1]?.y === 0,
    "one undo should restore a nudge with stale or duplicate ids",
  );

  verifyHeldNudgeHistory();
}

function verifyHeldNudgeHistory() {
  const localStore = createStore();
  localStore.set(syncExternalGraphAtom, createEditorGraph());
  const position = (id: string) =>
    localStore.get(graphAtom).nodes.find((node) => node.id === id)!.x;
  const hold = (dx: number, repeats: number) => {
    localStore.set(nudgeSelectedNodesAtom, { dx, dy: 0 });
    for (let index = 0; index < repeats; index += 1)
      localStore.set(nudgeSelectedNodesAtom, { dx, dy: 0, repeat: true });
  };

  localStore.set(selectionAtom, { nodeIds: ["a", "b"], edgeIds: [] });
  hold(1, 200);
  expect(
    localStore.get(historyAtom).length === 1 && position("a") === 201,
    "holding an arrow key should add one history entry",
  );
  hold(1, 9);
  expect(
    localStore.get(historyAtom).length === 2,
    "pressing the key again should start a new entry",
  );
  localStore.set(undoAtom);
  expect(position("a") === 201, "one undo should reverse only the last hold");
  localStore.set(undoAtom);
  expect(
    position("a") === 0 && position("b") === 120,
    "the next undo should restore the original positions",
  );
  localStore.set(redoAtom);
  localStore.set(redoAtom);
  expect(
    position("a") === 211 && position("b") === 331,
    "redo should restore each hold in full",
  );

  localStore.set(undoAtom);
  localStore.set(nudgeSelectedNodesAtom, { dx: 1, dy: 0, repeat: true });
  expect(
    localStore.get(historyAtom).length === 2,
    "a repeat after undo should not join the entry before it",
  );
  localStore.set(selectionAtom, { nodeIds: ["a"], edgeIds: [] });
  localStore.set(nudgeSelectedNodesAtom, { dx: 1, dy: 0, repeat: true });
  expect(
    localStore.get(historyAtom).length === 3,
    "moves of different nodes should stay separate",
  );
}

finish();

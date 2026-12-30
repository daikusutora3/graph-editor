"use client";

import { useStore } from "jotai";
import { useEffect } from "react";

import { useGraphCanvasApi } from "../../canvas/GraphCanvasProvider";
import {
  editorModeAtom,
  editorPanelAtom,
  editorViewAtom,
} from "../../shell/state/editor-atoms";
import { toggleEditorPanel } from "../../shell/state/editor-layout";

import { isEditorShortcutBlockedTarget } from "../../adapters/browser/shortcut-targets";
import { clearInteractionStateAtom } from "../../shell/state/editor-actions";
import {
  copyGraphSelectionAtom,
  cutGraphSelectionAtom,
  cycleSelectionColorAtom,
  nudgeSelectedNodesAtom,
  pasteGraphClipboardAtom,
  selectAllGraphAtom,
} from "../../shell/state/editor-shortcut-actions";
import {
  resolveGraphEditorShortcut,
  shouldPreventDefaultForGraphEditorShortcut,
  type GraphEditorShortcut,
} from "../../shell/state/editor-shortcuts";
import { observeExternalStorage } from "../../adapters/browser/stored-graph";
import {
  GRAPH_STORAGE_KEY,
  getGraphStorageContext,
} from "../../adapters/browser/graph-storage-context";
import {
  deleteSelectionAtom,
  redoAtom,
  undoAtom,
} from "../../shell/state/history-atoms";

export function useGraphEditorShortcuts() {
  const store = useStore();
  const canvas = useGraphCanvasApi();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = resolveGraphEditorShortcut(event);
      if (!shortcut || isEditorShortcutBlockedTarget(event.target, event.key)) {
        return;
      }

      const consumed = handleShortcut(shortcut);

      if (shouldPreventDefaultForGraphEditorShortcut(shortcut, consumed)) {
        event.preventDefault();
      }
    };

    const handleShortcut = (shortcut: GraphEditorShortcut) => {
      const panel = store.get(editorPanelAtom);
      switch (shortcut.type) {
        case "undo":
          store.set(undoAtom);
          return true;
        case "redo":
          store.set(redoAtom);
          return true;
        case "select-all":
          store.set(selectAllGraphAtom);
          return true;
        case "copy-selection":
          return store.set(copyGraphSelectionAtom);
        case "cut-selection":
          return store.set(cutGraphSelectionAtom);
        case "paste-clipboard":
          return store.set(pasteGraphClipboardAtom);
        case "set-mode":
          store.set(editorModeAtom, shortcut.mode);
          if (shortcut.mode !== "select" && panel !== null) {
            store.set(editorPanelAtom, null);
          }
          return false;
        case "cycle-selection-color":
          return store.set(cycleSelectionColorAtom);
        case "clear-interaction":
          if (panel !== null) {
            store.set(editorPanelAtom, null);
            return false;
          }
          store.set(clearInteractionStateAtom);
          return false;
        case "delete-selection":
          store.set(deleteSelectionAtom);
          return false;
        case "edit-selection":
          if (panel !== null) {
            return false;
          }
          return canvas.editSelection();
        case "toggle-panel":
          store.set(editorPanelAtom, toggleEditorPanel(panel, shortcut.panel));
          return true;
        case "toggle-view":
          store.set(editorPanelAtom, null);
          store.set(editorViewAtom, (view) =>
            view === "tikz" ? "visual" : "tikz",
          );
          return true;
        case "fit-view":
          canvas.fitView();
          return true;
        case "reset-zoom":
          canvas.resetZoom();
          return true;
        case "nudge-selection":
          return store.set(nudgeSelectedNodesAtom, shortcut);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canvas, store]);
}

export function useGraphExternalStorageSync() {
  useEffect(() => {
    if (getGraphStorageContext().kind === "example") return;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key === GRAPH_STORAGE_KEY || event.key === null) {
        observeExternalStorage(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
}

import { atom } from "jotai";

import { edgeDraftAtom, selectionAtom } from "./editor-atoms";
import type { EditorPanel } from "../../core/view/types";
import { graphAtom } from "./graph-atoms";

// The file panels stay mounted to keep their drafts. Only an open or closing
// export or PNG panel needs the whole graph.
const inactiveGraphAtom = atom(null);
export function filePanelGraphAtom(visiblePanel: EditorPanel | null) {
  return visiblePanel === "export" || visiblePanel === "png"
    ? graphAtom
    : inactiveGraphAtom;
}

export const inactiveGraphRevisionAtom = atom(0);

export const hasSelectionAtom = atom((get) => {
  const selection = get(selectionAtom);
  return selection.nodeIds.length > 0 || selection.edgeIds.length > 0;
});

export const edgeDraftSourceLabelAtom = atom((get) => {
  const sourceNodeId = get(edgeDraftAtom);
  if (sourceNodeId === null) return null;
  return (
    get(graphAtom).nodes.find((node) => node.id === sourceNodeId)?.label ?? null
  );
});

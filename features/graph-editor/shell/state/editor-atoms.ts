import { atom } from "jotai";

import type { GraphClipboardPayload } from "../../io/clipboard";
import type {
  EditorLayout,
  EditorPanel,
  EditorView,
  EdgeDraft,
  EditorMode,
  RangeSelectionFilter,
  SelectionState,
} from "../../core/view/types";
import { createEmptySelection } from "./editor-selection";

export const selectionAtom = atom<SelectionState>(createEmptySelection());

export const editorModeAtom = atom<EditorMode>("select");
export const rangeSelectionFilterAtom = atom<RangeSelectionFilter>("all");

export const edgeDraftAtom = atom<EdgeDraft>(null);

export const graphClipboardAtom = atom<GraphClipboardPayload | null>(null);

export const graphPasteCountAtom = atom(0);

export const editorLayoutAtom = atom<EditorLayout>("desktop");

export const editorPanelAtom = atom<EditorPanel | null>(null);
export const editorPanelOpenAtom = atom((get) => get(editorPanelAtom) !== null);

export const editorViewAtom = atom<EditorView>("visual");

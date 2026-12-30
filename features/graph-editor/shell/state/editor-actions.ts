import { atom } from "jotai";

import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import {
  replaceModelCommand,
  reverseEdgesCommand,
  updateSettingsCommand,
} from "../../core/graph/graph-intents";
import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { edgeDraftAtom, editorModeAtom, selectionAtom } from "./editor-atoms";
import { createEmptySelection } from "./editor-selection";
import { graphAtom } from "./graph-atoms";
import {
  acceptStorageBaseline,
  parseStoredGraph,
  scheduleStoredGraphWrite,
  flushStoredGraphWrite,
} from "../../adapters/browser/stored-graph";
import { commandErrorAtom, executeCommandAtom } from "./history-atoms";
import { leaveTikzDocumentAtom, openTikzTextAtom } from "./tikz-atoms";

export const clearInteractionStateAtom = atom(null, (_get, set) => {
  set(selectionAtom, createEmptySelection());
  set(edgeDraftAtom, null);
});

export const replaceGraphModelAtom = atom(
  null,
  (get, set, model: GraphModel) => {
    const before = get(graphAtom);
    const result = set(executeCommandAtom, replaceModelCommand(model));
    if (result.status === "rejected") return result;

    set(leaveTikzDocumentAtom, before);
    set(editorModeAtom, "select");
    set(clearInteractionStateAtom);
    return result;
  },
);

/** Opens a TikZ text that can be read. Its graph follows after a moment. */
export const openTikzAtom = atom(null, (_get, set, text: string) => {
  set(openTikzTextAtom, text);
  set(editorModeAtom, "select");
  set(clearInteractionStateAtom);
});

export const clearGraphAtom = atom(null, (get, set) => {
  const graph = get(graphAtom);

  if (graph.nodes.length === 0 && graph.edges.length === 0) {
    return;
  }

  set(replaceGraphModelAtom, createEmptyGraphModel(graph.settings));
});

export const updateGraphSettingsAtom = atom(
  null,
  (_get, set, patch: Partial<GraphSettings>) => {
    set(executeCommandAtom, updateSettingsCommand(patch));
  },
);

export const reverseAllDirectedEdgesAtom = atom(null, (get, set) => {
  const graph = get(graphAtom);

  if (!graph.settings.directed) {
    return false;
  }

  const edgeIds = graph.edges
    .filter((edge) => edge.source !== edge.target)
    .map((edge) => edge.id);

  if (edgeIds.length === 0) {
    return false;
  }

  set(executeCommandAtom, reverseEdgesCommand(edgeIds));
  return true;
});

export const resolveStorageConflictAtom = atom(
  null,
  (get, set, raw: string | null, fresh = false) => {
    const model = fresh
      ? createEmptyGraphModel(get(graphAtom).settings)
      : parseStoredGraph(raw);
    if (!model) {
      const message = "Invalid stored graph";
      const failure = { reason: "invalid-graph" as const, message };
      set(commandErrorAtom, failure);
      return { status: "rejected" as const, ...failure };
    }
    const before = get(graphAtom);
    const result = set(executeCommandAtom, replaceModelCommand(model));
    if (result.status === "rejected") return result;
    if (fresh) set(leaveTikzDocumentAtom, before);
    acceptStorageBaseline(raw);
    if (fresh) scheduleStoredGraphWrite(result.graph);
    return result;
  },
);

export const retryGraphSaveAtom = atom(null, () => flushStoredGraphWrite());

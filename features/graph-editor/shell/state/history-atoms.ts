import { atom, type Setter } from "jotai";
import {
  GraphContractError,
  type GraphContractReason,
} from "../../core/graph/graph-json";

import { deleteSelectionCommand } from "../../core/graph/graph-intents";
import { prepareGraphPatch } from "../../core/graph/graph-patch";
import { prepareGraphTransaction } from "../../core/graph/graph-transaction";
import type {
  GraphModel,
  GraphIntent,
  GraphTransaction,
  GraphPatch,
} from "../../core/graph/model";
import { edgeDraftAtom, selectionAtom } from "./editor-atoms";
import {
  createEmptySelection,
  pruneSelectionForGraph,
} from "./editor-selection";
import type { SelectionState } from "../../core/view/types";
import { graphAtom, graphRevisionAtom, commitGraphAtom } from "./graph-atoms";

export type CommandFailure = {
  message: string;
  reason: GraphContractReason | "operation";
};
export type CommandResult =
  | { status: "applied" | "noop"; graph: GraphModel }
  | ({ status: "rejected" } & CommandFailure);
export const commandErrorAtom = atom<CommandFailure | null>(null);

export const historyAtom = atom<GraphTransaction[]>([]);
export const futureAtom = atom<GraphTransaction[]>([]);
export const canUndoAtom = atom((get) => get(historyAtom).length > 0);
export const canRedoAtom = atom((get) => get(futureAtom).length > 0);

const MAX_HISTORY_ENTRIES = 150;

const MAX_HISTORY_RETAINED_BYTES = 32 * 1024 * 1024;
const historyCostCache = new WeakMap<GraphTransaction, number>();

export const executeCommandAtom = atom(
  null,
  (
    get,
    set,
    intent: GraphIntent,
    { mergeMoves = false }: { mergeMoves?: boolean } = {},
  ): CommandResult => {
    const graph = get(graphAtom);
    let prepared;
    try {
      prepared = prepareGraphTransaction(graph, intent, get(graphRevisionAtom));
    } catch (error) {
      const failure = {
        message: error instanceof Error ? error.message : String(error),
        reason:
          error instanceof GraphContractError ? error.reason : "operation",
      } satisfies CommandFailure;
      set(commandErrorAtom, failure);
      return { status: "rejected", ...failure };
    }
    set(commandErrorAtom, null);

    if (!prepared) {
      return { status: "noop", graph };
    }

    const { after, transaction } = prepared;
    commitEdit(set, prepared, transaction.afterRevision);
    const history = get(historyAtom);
    const merged =
      mergeMoves && get(futureAtom).length === 0
        ? mergeMoveTransactions(history.at(-1), transaction)
        : null;
    set(
      historyAtom,
      merged
        ? appendHistory(history.slice(0, -1), merged)
        : appendHistory(history, transaction),
    );
    set(futureAtom, []);
    return { status: "applied", graph: after };
  },
);

/** Every edit, including undo and redo, saves the validated document. */
function commitEdit(
  set: Setter,
  { after, serialized }: { after: GraphModel; serialized: string },
  revision: number,
) {
  set(commitGraphAtom, after, serialized);
  set(graphRevisionAtom, revision);
  set(edgeDraftAtom, null);
  set(selectionAtom, (selection) => pruneSelectionForGraph(selection, after));
}

export const undoAtom = historyStep("undo");
export const redoAtom = historyStep("redo");

function historyStep(direction: "undo" | "redo") {
  const undo = direction === "undo";
  return atom(null, (get, set) => {
    const history = get(historyAtom);
    const future = get(futureAtom);
    const transaction = undo ? history.at(-1) : future[0];
    if (!transaction) return;

    const { beforeRevision, afterRevision, backward, forward } = transaction;
    if (get(graphRevisionAtom) !== (undo ? afterRevision : beforeRevision)) {
      set(historyAtom, []);
      set(futureAtom, []);
      return;
    }

    const prepared = prepareGraphPatch(
      get(graphAtom),
      undo ? backward : forward,
    );
    set(commandErrorAtom, null);
    commitEdit(set, prepared, undo ? beforeRevision : afterRevision);
    if (undo) {
      set(historyAtom, history.slice(0, -1));
      set(futureAtom, [transaction, ...future]);
    } else {
      set(historyAtom, appendHistory(history, transaction));
      set(futureAtom, future.slice(1));
    }
  });
}

export const deleteSelectionAtom = atom(
  null,
  (get, set, selection: SelectionState = get(selectionAtom)) => {
    if (selection.nodeIds.length === 0 && selection.edgeIds.length === 0) {
      return;
    }

    set(executeCommandAtom, deleteSelectionCommand(selection));
    set(selectionAtom, createEmptySelection());
  },
);

/** Joins two moves of the same nodes, so that one undo reverses both. */
function mergeMoveTransactions(
  previous: GraphTransaction | undefined,
  next: GraphTransaction,
): GraphTransaction | null {
  if (
    !previous ||
    previous.label !== next.label ||
    previous.afterRevision !== next.beforeRevision
  ) {
    return null;
  }

  const previousNodes = updatedNodes(previous);
  const nextNodes = updatedNodes(next);
  if (
    !previousNodes ||
    !nextNodes ||
    previousNodes.length !== nextNodes.length ||
    previousNodes.some(({ id }, index) => id !== nextNodes[index]!.id)
  ) {
    return null;
  }

  return {
    ...next,
    backward: previous.backward,
    beforeRevision: previous.beforeRevision,
  };
}

/** An append also has a put, but its inverse removes the new nodes. */
function updatedNodes({ forward, backward }: GraphTransaction) {
  const { nodes, edges, settings } = forward;
  if (
    edges ||
    settings ||
    nodes?.order ||
    nodes?.remove ||
    backward.nodes?.remove
  )
    return null;
  return nodes?.put;
}

function appendHistory(
  history: GraphTransaction[],
  transaction: GraphTransaction,
) {
  const nextHistory = [...history, transaction];
  let retainedBytes = 0;
  let start = nextHistory.length;
  while (start > 0 && nextHistory.length - start < MAX_HISTORY_ENTRIES) {
    const cost = estimateTransactionBytes(nextHistory[start - 1]!);

    if (
      start < nextHistory.length &&
      retainedBytes + cost > MAX_HISTORY_RETAINED_BYTES
    )
      break;
    retainedBytes += cost;
    start -= 1;
  }
  return start === 0 ? nextHistory : nextHistory.slice(start);
}

function estimateTransactionBytes(transaction: GraphTransaction) {
  const cached = historyCostCache.get(transaction);
  if (cached !== undefined) return cached;
  const cost =
    256 +
    transaction.label.length * 2 +
    estimatePatchBytes(transaction.forward) +
    estimatePatchBytes(transaction.backward);
  historyCostCache.set(transaction, cost);
  return cost;
}

function estimatePatchBytes(patch: GraphPatch) {
  let bytes = 256;
  for (const section of [patch.nodes, patch.edges]) {
    if (!section) continue;
    for (const ids of [section.remove, section.order])
      if (ids)
        bytes += 64 + ids.reduce((sum, id) => sum + 8 + id.length * 2, 0);
    for (const element of section.put ?? []) {
      bytes += 256;
      for (const value of Object.values(element)) {
        if (typeof value === "string") bytes += value.length * 2;
        else if (value && typeof value === "object") bytes += 128;
      }
    }
  }
  if (patch.settings) bytes += 256;
  return bytes;
}

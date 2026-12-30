import { atom, type Getter, type Setter } from "jotai";

import { runTaskSlice } from "../../compute/run-in-slices";
import { withMeasuredNodeGeometry } from "../../adapters/browser/node-geometry";
import {
  createOverlapTask,
  type OverlapResult,
} from "../../layouts/resolve-node-overlaps";
import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
} from "../../compute/worker-client";
import { withRustKernelSuppressed } from "../../compute/rust-kernel";

import { createMoveNodesCommand } from "../../core/graph/graph-intents";
import type { GraphIntent } from "../../core/graph/model";
import {
  createManualLayoutCommand,
  createManualLayoutTask,
  type LayoutKind,
} from "../../layouts/manual-layouts";
import { editorModeAtom, selectionAtom } from "./editor-atoms";
import { graphAtom, graphRevisionAtom } from "./graph-atoms";
import { executeCommandAtom } from "./history-atoms";

const layoutControllerAtom = atom<AbortController | null>(null);

export const layoutPendingAtom = atom(
  (get) => get(layoutControllerAtom) !== null,
);

export const applyManualLayoutAtom = atom(
  null,
  (
    get,
    set,
    kind: LayoutKind,
    options?: {
      signal?: AbortSignal;
      rootNodeId?: string | null;
      selectMode?: boolean;
    },
  ) => {
    if (options?.signal?.aborted) {
      return { status: "rejected" as const, message: "Layout cancelled" };
    }
    get(layoutControllerAtom)?.abort();
    set(layoutControllerAtom, null);
    const selection = get(selectionAtom);
    const rootNodeId =
      options?.rootNodeId === null
        ? undefined
        : (options?.rootNodeId ??
          (selection.nodeIds.length === 1 ? selection.nodeIds[0] : undefined));

    if (options?.selectMode !== false) set(editorModeAtom, "select");
    if (kind === "spread" || kind === "force")
      return applyBackgroundLayout(get, set, kind, rootNodeId, options?.signal);

    const measured = withMeasuredNodeGeometry(get(graphAtom));
    return set(
      executeCommandAtom,
      createManualLayoutCommand(measured, kind, rootNodeId),
    );
  },
);

// Only these two layouts can yield. Never apply a result to a newer revision.
async function applyBackgroundLayout(
  get: Getter,
  set: Setter,
  kind: "spread" | "force",
  rootNodeId: string | undefined,
  signal?: AbortSignal,
) {
  const graph = get(graphAtom);
  const revision = get(graphRevisionAtom);
  const measured = withMeasuredNodeGeometry(graph);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) controller.abort();
  set(layoutControllerAtom, controller);
  const superseded = () =>
    controller.signal.aborted ||
    get(graphAtom) !== graph ||
    get(graphRevisionAtom) !== revision;
  try {
    let computed =
      kind === "spread"
        ? await computeOverlapsInWorker(measured, controller.signal)
        : await computeLayoutInWorker(
            measured,
            kind,
            rootNodeId,
            controller.signal,
          );
    if (!computed) {
      const task: Generator<void, GraphIntent | OverlapResult> =
        kind === "spread"
          ? createOverlapTask(measured)
          : createManualLayoutTask(measured, kind, rootNodeId);
      while (!superseded()) {
        const step = withRustKernelSuppressed(() => runTaskSlice(task));
        if (step.done) {
          computed = step.value;
          break;
        }
        // eslint-disable-next-line no-await-in-loop
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
    if (!computed || superseded())
      return {
        status: "rejected" as const,
        message: "Layout superseded",
      };
    if (!("positions" in computed)) return set(executeCommandAtom, computed);
    const command = set(
      executeCommandAtom,
      createMoveNodesCommand("Resolve overlaps", computed.positions),
    );
    return { ...command, overlap: computed };
  } finally {
    signal?.removeEventListener("abort", abort);
    controller.abort();
    if (get(layoutControllerAtom) === controller)
      set(layoutControllerAtom, null);
  }
}

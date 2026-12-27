import {
  layoutKinds as kinds,
  manualLayoutDisabledReasonCode,
  type LayoutDisabledReason,
  type LayoutKind,
} from "../layouts/manual-layouts";
import { applyManualLayoutAtom } from "../shell/state/editor-actions";
import { graphAtom } from "../shell/state/graph-atoms";
import { fail, isRecord, hasOnly } from "./tool-primitives";
import { tryRequestFit } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

const rootedKinds = new Set<LayoutKind>(["bfs", "tree", "radial"]);
const unavailableMessages: Record<LayoutDisabledReason, string> = {
  emptyGraph: "Add nodes before applying a layout.",
  tooLargeGraph:
    "This graph is too large for the force layout; choose another layout.",
  notForest: "Tree layout requires a forest without cycles.",
  dagRequiresDirected: "DAG layout requires a directed graph.",
  notDag: "DAG layout requires a directed graph without cycles.",
  notBipartite: "Bipartite layout requires a bipartite graph.",
  sccRequiresDirected: "SCC layout requires a directed graph.",
};

export function createLayoutTool({
  store,
  revision,
  requestFit,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "apply_layout",
    description:
      "Arrange the current graph using an editor layout. For BFS, tree and radial layouts, optionally specify rootNodeId; otherwise the layout chooses its default root. The change can be undone.",
    inputSchema: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: kinds,
          description:
            "Layout: force, bfs, spread, tree, dagLayer, bipartite, scc, radial, circle, grid, line, or concentric.",
        },
        expectedRevision: {
          type: "string",
          description:
            "Current graph revision obtained from a graph read tool.",
        },
        rootNodeId: {
          type: "string",
          description:
            "Optional existing node ID for bfs, tree, or radial layout.",
        },
      },
      required: ["kind", "expectedRevision"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: false },
    execute: async (input, options) => {
      if (!isRecord(input)) {
        return fail(
          "invalid-input",
          "Provide a layout kind and current graph revision.",
        );
      }
      if (
        !hasOnly(input, ["kind", "expectedRevision", "rootNodeId"]) ||
        typeof input.kind !== "string" ||
        !kinds.includes(input.kind as LayoutKind) ||
        typeof input.expectedRevision !== "string" ||
        (input.rootNodeId !== undefined && typeof input.rootNodeId !== "string")
      ) {
        return fail(
          "invalid-input",
          "Provide a supported layout kind, current graph revision, and optional root node ID.",
        );
      }
      const kind = input.kind as LayoutKind;
      if (input.expectedRevision !== revision()) {
        return fail(
          "stale-revision",
          "The graph has changed. Read it again before applying a layout.",
        );
      }
      const graph = store.get(graphAtom);
      if (input.rootNodeId !== undefined && !rootedKinds.has(kind)) {
        return fail(
          "invalid-root",
          "A root node can only be specified for bfs, tree, or radial layouts.",
        );
      }
      if (
        typeof input.rootNodeId === "string" &&
        !graph.nodes.some((node) => node.id === input.rootNodeId)
      ) {
        return fail(
          "invalid-root",
          "The root node ID does not exist in the current graph. Read the graph to choose an existing node.",
        );
      }
      const reason = manualLayoutDisabledReasonCode(kind, graph);
      if (reason) return fail(reason, unavailableMessages[reason]);
      if (options?.signal.aborted)
        return fail("cancelled", "Layout was cancelled before it started.");
      try {
        const outcome = await store.set(applyManualLayoutAtom, kind, {
          signal: options?.signal,
          selectMode: false,
          rootNodeId: input.rootNodeId ?? null,
        });
        if (outcome.status === "rejected") {
          return fail("layout-failed", outcome.message);
        }
        const fitRequested =
          kind !== "spread" && tryRequestFit(requestFit, outcome.graph);
        return {
          ok: true,
          status: outcome.status,
          revision: revision(),
          fitRequested,
          ...("overlap" in outcome
            ? { remainingOverlaps: outcome.overlap.remainingPairs }
            : {}),
        };
      } catch {
        return fail(
          "layout-failed",
          "Layout failed or was cancelled. Read the current graph before retrying.",
        );
      }
    },
  };
}

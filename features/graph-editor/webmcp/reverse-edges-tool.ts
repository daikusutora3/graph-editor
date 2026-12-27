import { filterAddableEdges } from "../core/graph/edge-constraints";
import { reverseEdgesCommand } from "../core/graph/graph-intents";
import { GRAPH_MAX_EDGES } from "../core/graph/graph-limits";
import { selectionAtom } from "../shell/state/editor-atoms";
import { graphAtom } from "../shell/state/graph-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import {
  createResolver,
  edgeSelectorSchema,
  fail,
  hasOnly,
  isRecord,
} from "./tool-primitives";
import { edgeFilterSchema, resolveFilterTargets } from "./element-filters";
import { editCancelled } from "./tool-execution";
import {
  hasBatchOptions,
  missingSelectionRevision,
  targetModeCount,
} from "./element-input";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export function createReverseEdgesTool({
  store,
  revision,
  selectionRevision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "reverse_edges",
    description:
      "Reverse directed edges in one undo step. Choose explicit edges, edgeFilter, selectedEdges, or allEdges. A filter preserves the current selection. Self-loops stay unchanged; invalid reversals reject the entire request. Report any nonNumericWeights excluded from a weight filter.",
    inputSchema: {
      type: "object",
      properties: {
        edges: {
          type: "array",
          maxItems: GRAPH_MAX_EDGES,
          items: edgeSelectorSchema,
          description: "Explicit edge IDs or unique endpoint selectors.",
        },
        edgeFilter: edgeFilterSchema,
        allEdges: {
          type: "boolean",
          description: "Reverse all edges; omit edges and selectedEdges.",
        },
        selectedEdges: {
          type: "boolean",
          description:
            "Reverse selected edges; requires expectedSelectionRevision and excludes edges/allEdges.",
        },
        expectedRevision: {
          type: "string",
          description: "Current graph revision from a read tool.",
        },
        expectedSelectionRevision: {
          type: "string",
          description:
            "Selection revision from get_graph_summary; required for selectedEdges.",
        },
      },
      required: ["expectedRevision"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: false },
    execute: async (input, options) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, [
          "edges",
          "edgeFilter",
          "allEdges",
          "selectedEdges",
          "expectedRevision",
          "expectedSelectionRevision",
        ]) ||
        !hasBatchOptions(input) ||
        missingSelectionRevision(input) ||
        targetModeCount(
          input.edges,
          input.edgeFilter,
          input.selectedEdges,
          input.allEdges,
        ) > 1
      ) {
        return fail(
          "invalid-input",
          "Provide edge selectors, allEdges, or selectedEdges with its selection revision, plus the current graph revision.",
        );
      }
      if (input.expectedRevision !== revision())
        return fail(
          "stale-revision",
          "The graph changed. Read it again before reversing edges.",
        );
      if (
        input.expectedSelectionRevision !== undefined &&
        input.expectedSelectionRevision !== selectionRevision()
      )
        return fail(
          "stale-selection",
          "The selection changed. Read the current graph summary before reversing selected edges.",
        );
      const graph = store.get(graphAtom);
      if (!graph.settings.directed)
        return fail(
          "undirected-graph",
          "Reversing edges requires a directed graph.",
        );
      const filtered =
        input.edgeFilter !== undefined
          ? resolveFilterTargets(graph, undefined, input.edgeFilter)
          : undefined;
      if (filtered && !filtered.ok) return filtered;
      let targetIds: Set<string>;
      if (filtered) targetIds = filtered.edgeIds;
      else if (input.allEdges === true)
        targetIds = new Set(graph.edges.map((edge) => edge.id));
      else {
        const selectors =
          input.selectedEdges === true
            ? store.get(selectionAtom).edgeIds.map((id) => ({ id }))
            : (input.edges ?? []);
        const resolved = createResolver(graph).edgeIds(selectors);
        if ("error" in resolved) return resolved.error;
        targetIds = resolved.value;
      }
      if (!targetIds.size)
        return fail(
          "no-targets",
          "There are no edges in the requested target.",
        );
      const targets = graph.edges.filter((edge) => targetIds.has(edge.id));
      const reversible = targets.filter((edge) => edge.source !== edge.target);
      const loops = targets.length - reversible.length;
      const movingIds = new Set(reversible.map((edge) => edge.id));
      const base = {
        ...graph,
        edges: graph.edges.filter((edge) => !movingIds.has(edge.id)),
      };
      const reversed = reversible.map((edge) => ({
        ...edge,
        source: edge.target,
        target: edge.source,
      }));
      if (filterAddableEdges(base, reversed).length !== reversed.length)
        return fail(
          "edge-not-allowed",
          "Reversing these edges would violate the graph's edge constraints. No edges were changed.",
        );
      if (options?.signal.aborted) return editCancelled();
      const result = reversible.length
        ? store.set(executeCommandAtom, reverseEdgesCommand([...movingIds]))
        : { status: "noop" as const };
      if (result.status === "rejected")
        return fail(result.reason, result.message);
      return {
        ok: true,
        status: result.status,
        revision: revision(),
        selectionRevision: selectionRevision(),
        reversedEdges: reversible.length,
        unchangedSelfLoops: loops,
        ...(filtered ? { nonNumericWeights: filtered.nonNumericWeights } : {}),
      };
    },
  };
}

import { GRAPH_MAX_EDGES, GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { deleteSelectionCommand } from "../core/graph/graph-intents";
import { graphAtom } from "../shell/state/graph-atoms";
import { selectionAtom } from "../shell/state/editor-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import {
  createResolver,
  fail,
  hasOnly,
  isNodeSelector,
  isRecord,
  edgeSelectorSchema,
  nodeSelectorSchema,
} from "./tool-primitives";
import {
  nodeFilterSchema,
  edgeFilterSchema,
  resolveFilterTargets,
} from "./element-filters";
import {
  hasBatchOptions,
  selectionIsEmpty,
  missingSelectionRevision,
  targetModeCount,
} from "./element-input";
import { editCancelled } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export function createBatchDeleteTool({
  store,
  revision,
  selectionRevision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "delete_graph_elements",
    description:
      "Delete nodes and/or edges in one undo step. Specify IDs or labels, current selection, or conditions such as color, neighbors, or weight. Filters do not change the screen selection; deleted selected elements are removed from it. Deleting nodes also removes their connected edges. Report nonNumericWeights if greater than zero.",
    inputSchema: {
      type: "object",
      properties: {
        nodes: {
          type: "array",
          maxItems: GRAPH_MAX_NODES,
          items: nodeSelectorSchema,
          description: "Nodes identified by ID or exact unique label.",
        },
        edges: {
          type: "array",
          maxItems: GRAPH_MAX_EDGES,
          items: edgeSelectorSchema,
          description:
            "Edges by ID or unique endpoints. Parallel edges require an ID.",
        },
        nodeFilter: {
          ...nodeFilterSchema,
          description:
            "Delete nodes matching these conditions without changing the selection. Do not combine with nodes or selectedNodes.",
        },
        edgeFilter: {
          ...edgeFilterSchema,
          description:
            "Delete edges matching these conditions without changing the selection. Do not combine with edges or selectedEdges. Weight bounds are inclusive; use decimal strings for exact large values. Non-comparable weights are counted and excluded.",
        },
        selectedNodes: {
          type: "boolean",
          description:
            "Delete all currently selected nodes; omit nodes. Requires expectedSelectionRevision. Connected edges are also deleted.",
        },
        selectedEdges: {
          type: "boolean",
          description:
            "Delete all currently selected edges; omit edges. Requires expectedSelectionRevision.",
        },
        expectedSelectionRevision: {
          type: "string",
          description:
            "The selection.revision from get_graph_summary; required for selectedNodes or selectedEdges.",
        },
        expectedRevision: {
          type: "string",
          description: "Current graph revision from a read tool.",
        },
      },
      required: ["expectedRevision"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      untrustedContentHint: false,
      consequentialHint: true,
    },
    execute: async (input, options) => {
      const missingRevision = missingSelectionRevision(input);
      if (missingRevision) return missingRevision;
      if (
        isRecord(input) &&
        (targetModeCount(input.nodes, input.nodeFilter, input.selectedNodes) >
          1 ||
          targetModeCount(input.edges, input.edgeFilter, input.selectedEdges) >
            1)
      )
        return fail(
          "invalid-input",
          "Choose one target mode per element type: explicit list, selection, or filter.",
        );
      if (
        !isRecord(input) ||
        !hasOnly(input, [
          "nodes",
          "edges",
          "selectedNodes",
          "selectedEdges",
          "nodeFilter",
          "edgeFilter",
          "expectedSelectionRevision",
          "expectedRevision",
        ]) ||
        !hasBatchOptions(input)
      )
        return fail(
          "invalid-input",
          "Provide node and/or edge selectors and the current revision.",
        );
      if (input.expectedRevision !== revision())
        return fail(
          "stale-revision",
          "The graph changed. Read it again before deleting elements.",
        );
      if (
        input.expectedSelectionRevision !== undefined &&
        input.expectedSelectionRevision !== selectionRevision()
      )
        return fail(
          "stale-selection",
          "The selection changed. Read the current graph summary before deleting selected elements.",
        );
      const graph = store.get(graphAtom);
      const selection = store.get(selectionAtom);
      const filtered =
        input.nodeFilter !== undefined || input.edgeFilter !== undefined
          ? resolveFilterTargets(graph, input.nodeFilter, input.edgeFilter)
          : undefined;
      if (filtered && !filtered.ok) return filtered;
      const nodes: unknown[] =
        input.selectedNodes === true
          ? selection.nodeIds.map((id) => ({ id }))
          : (input.nodes ?? []);
      const edgeSelectors: unknown[] =
        input.selectedEdges === true
          ? selection.edgeIds.map((id) => ({ id }))
          : (input.edges ?? []);
      if (selectionIsEmpty(input, selection))
        return fail(
          "no-targets",
          "The selection has no elements of the requested type.",
        );
      if (!nodes.length && !edgeSelectors.length && !filtered)
        return fail(
          "invalid-input",
          "List at least one node or edge to delete.",
        );
      const resolver = createResolver(graph);
      const nodeIds = new Set<string>(filtered?.nodeIds ?? []);
      for (const selector of nodes) {
        if (!isNodeSelector(selector))
          return fail(
            "invalid-input",
            "Identify each node by one ID or exact label.",
          );
        const resolved = resolver.node(selector);
        if ("error" in resolved) return resolved.error;
        if (nodeIds.has(resolved.value.id))
          return fail(
            "duplicate-target",
            "The same node was specified more than once.",
          );
        nodeIds.add(resolved.value.id);
      }
      const edges = resolver.edgeIds(edgeSelectors);
      if ("error" in edges) return edges.error;
      const edgeIds =
        input.edgeFilter !== undefined && filtered
          ? filtered.edgeIds
          : edges.value;
      if (options?.signal.aborted) return editCancelled();
      const result = store.set(
        executeCommandAtom,
        deleteSelectionCommand({
          nodeIds: [...nodeIds],
          edgeIds: [...edgeIds],
        }),
      );
      if (result.status === "rejected")
        return fail(result.reason, result.message);
      return {
        ok: true,
        status: result.status,
        revision: revision(),
        selectionRevision: selectionRevision(),
        deletedNodes: graph.nodes.length - result.graph.nodes.length,
        deletedEdges: graph.edges.length - result.graph.edges.length,
        ...(filtered ? { nonNumericWeights: filtered.nonNumericWeights } : {}),
      };
    },
  };
}

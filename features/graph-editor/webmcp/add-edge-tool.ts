import { nanoid } from "nanoid";

import { normalizeEdgeWeightInput } from "../core/graph/edit-values";
import { canUseEdgeEndpoints } from "../core/graph/edge-constraints";
import { addEdgeCommand } from "../core/graph/graph-intents";
import { graphAtom } from "../shell/state/graph-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import {
  staleRevision,
  expectedRevisionSchema,
  fail,
  hasOnly,
  isRecord,
  isNodeSelector,
  resolveUniqueNode,
} from "./tool-primitives";
import { isWeight } from "./element-input";
import { editCancelled } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

const nodeSelectorSchema = {
  type: "object",
  description:
    "Identify one node by id or by an exact, unique label. Supply exactly one.",
  properties: {
    id: { type: "string", description: "Node id from get_graph_summary." },
    label: { type: "string", description: "Exact node label; must be unique." },
  },
  additionalProperties: false,
};

const endpointErrors = {
  ambiguous:
    "More than one node has this label. Read the graph and select a node by id.",
};

export function createAddEdgeTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "add_edge",
    description:
      "Add an edge between two existing nodes without replacing the graph. Identify endpoints by id or exact unique label. Read the graph first and pass its revision. Undo is available in the editor.",
    inputSchema: {
      type: "object",
      properties: {
        source: nodeSelectorSchema,
        target: nodeSelectorSchema,
        weight: {
          type: ["string", "number"],
          description:
            "Weight for a weighted graph; defaults to 1. Numbers and text are accepted.",
        },
        expectedRevision: expectedRevisionSchema,
      },
      required: ["source", "target", "expectedRevision"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    execute: async (input, options) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, ["source", "target", "weight", "expectedRevision"]) ||
        !isNodeSelector(input.source) ||
        !isNodeSelector(input.target) ||
        typeof input.expectedRevision !== "string" ||
        (input.weight !== undefined && !isWeight(input.weight))
      ) {
        return fail(
          "invalid-input",
          "Provide source and target selectors, an optional valid weight, and the current revision.",
        );
      }
      if (input.expectedRevision !== revision())
        return staleRevision("editing");
      const graph = store.get(graphAtom);
      if (!graph.settings.weighted && input.weight !== undefined)
        return fail(
          "unweighted-graph",
          "The graph is unweighted; a weight cannot be added.",
        );
      const source = resolveUniqueNode(
        graph.nodes,
        input.source,
        endpointErrors,
      );
      if ("error" in source) return source.error;
      const target = resolveUniqueNode(
        graph.nodes,
        input.target,
        endpointErrors,
      );
      if ("error" in target) return target.error;
      if (!canUseEdgeEndpoints(graph, source.value.id, target.value.id))
        return fail(
          "edge-not-allowed",
          "This edge is not allowed by the graph's self-loop or multiple-edge settings.",
        );
      if (options?.signal.aborted) return editCancelled();
      const id = nanoid();
      const result = store.set(
        executeCommandAtom,
        addEdgeCommand({
          id,
          source: source.value.id,
          target: target.value.id,
          weight: graph.settings.weighted
            ? normalizeEdgeWeightInput(String(input.weight ?? 1))
            : undefined,
        }),
      );
      if (result.status === "rejected")
        return fail(result.reason, result.message);
      return {
        ok: true,
        status: result.status,
        revision: revision(),
        edgeId: id,
        sourceId: source.value.id,
        targetId: target.value.id,
      };
    },
  };
}

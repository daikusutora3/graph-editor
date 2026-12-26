import { nanoid } from "nanoid";

import { normalizeEdgeWeightInput } from "../core/graph/edit-values";
import { canUseEdgeEndpoints } from "../core/graph/edge-constraints";
import { addEdgeCommand } from "../core/graph/graph-intents";
import { isGraphText } from "../core/graph/graph-limits";
import type { GraphModel, GraphNode } from "../core/graph/model";
import { graphAtom } from "../shell/state/graph-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import {
  fail,
  hasOnly,
  isRecord,
  isNodeSelector,
  type NodeSelector,
} from "./tool-primitives";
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

function resolveNode(
  model: GraphModel,
  selector: NodeSelector,
): { node: GraphNode } | { error: ReturnType<typeof fail> } {
  const matches =
    selector.id !== undefined
      ? model.nodes.filter((node) => node.id === selector.id)
      : model.nodes.filter((node) => node.label === selector.label);
  if (matches.length === 0)
    return {
      error: fail(
        "node-not-found",
        "No node matches the selector. Read the graph and try again.",
      ),
    };
  if (matches.length > 1)
    return {
      error: fail(
        "ambiguous-node",
        "More than one node has this label. Read the graph and select a node by id.",
      ),
    };
  return { node: matches[0] };
}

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
        expectedRevision: {
          type: "string",
          description: "Current graph revision from a read tool.",
        },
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
        (input.weight !== undefined &&
          !(
            typeof input.weight === "string" && isGraphText(input.weight.trim())
          ) &&
          !(typeof input.weight === "number" && Number.isFinite(input.weight)))
      ) {
        return fail(
          "invalid-input",
          "Provide source and target selectors, an optional valid weight, and the current revision.",
        );
      }
      if (input.expectedRevision !== revision())
        return fail(
          "stale-revision",
          "The graph changed. Read it again before editing.",
        );
      const graph = store.get(graphAtom);
      if (!graph.settings.weighted && input.weight !== undefined)
        return fail(
          "unweighted-graph",
          "The graph is unweighted; a weight cannot be added.",
        );
      const source = resolveNode(graph, input.source);
      if ("error" in source) return source.error;
      const target = resolveNode(graph, input.target);
      if ("error" in target) return target.error;
      if (!canUseEdgeEndpoints(graph, source.node.id, target.node.id))
        return fail(
          "edge-not-allowed",
          "This edge is not allowed by the graph's self-loop or multiple-edge settings.",
        );
      if (options?.signal.aborted)
        return fail(
          "cancelled",
          "The operation was cancelled before the graph changed.",
        );
      const id = nanoid();
      const result = store.set(
        executeCommandAtom,
        addEdgeCommand({
          id,
          source: source.node.id,
          target: target.node.id,
          ...(graph.settings.weighted
            ? {
                weight: normalizeEdgeWeightInput(
                  input.weight === undefined ? "1" : String(input.weight),
                ),
              }
            : {}),
        }),
      );
      if (result.status === "rejected")
        return fail(result.reason, result.message);
      return {
        ok: true,
        status: result.status,
        revision: revision(),
        edgeId: id,
        sourceId: source.node.id,
        targetId: target.node.id,
      };
    },
  };
}

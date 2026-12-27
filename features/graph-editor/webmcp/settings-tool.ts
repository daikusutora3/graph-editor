import { updateSettingsCommand } from "../core/graph/graph-intents";
import type { GraphSettings } from "../core/graph/model";
import { graphAtom } from "../shell/state/graph-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import { fail, isRecord, hasOnly } from "./tool-primitives";
import { editCancelled } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export function createSettingsTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "update_graph_settings",
    description:
      "Change graph direction, weights, index base, grid snapping or label visibility. Changing indexBase can relabel numeric nodes. Enabling weights fills missing weights with 1. Undo is available.",
    inputSchema: {
      type: "object",
      properties: {
        directed: { type: "boolean", description: "Show directed edges." },
        weighted: {
          type: "boolean",
          description: "Show edge weights; disabling preserves stored weights.",
        },
        indexBase: {
          type: "integer",
          enum: [0, 1],
          description:
            "Numbering base; changing this can relabel numeric nodes.",
        },
        snapToGrid: { type: "boolean" },
        showNodeLabels: { type: "boolean" },
        expectedRevision: {
          type: "string",
          description: "Current graph revision from a read tool.",
        },
      },
      required: ["expectedRevision"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: false },
    execute: async (input, options) => {
      if (!isRecord(input))
        return fail(
          "invalid-input",
          "Provide settings to change and the current revision.",
        );
      const invalid = () =>
        fail(
          "invalid-input",
          "Provide valid graph settings and the current revision.",
        );
      const booleanKeys = [
        "directed",
        "weighted",
        "snapToGrid",
        "showNodeLabels",
      ] as const;
      if (
        !hasOnly(input, [...booleanKeys, "indexBase", "expectedRevision"]) ||
        typeof input.expectedRevision !== "string"
      )
        return invalid();
      const patch: Partial<GraphSettings> = {};
      for (const key of booleanKeys) {
        const value = input[key];
        if (value === undefined) continue;
        if (typeof value !== "boolean") return invalid();
        patch[key] = value;
      }
      if (input.indexBase !== undefined) {
        if (input.indexBase !== 0 && input.indexBase !== 1) return invalid();
        patch.indexBase = input.indexBase;
      }
      if (!Object.keys(patch).length) return invalid();
      if (input.expectedRevision !== revision())
        return fail(
          "stale-revision",
          "The graph changed. Read it again before changing settings.",
        );
      if (options?.signal.aborted) return editCancelled();
      const before = store.get(graphAtom);
      const result = store.set(
        executeCommandAtom,
        updateSettingsCommand(patch),
      );
      if (result.status === "rejected")
        return fail(result.reason, result.message);
      return {
        ok: true,
        status: result.status,
        revision: revision(),
        settings: result.graph.settings,
        relabeledNodes: result.graph.nodes.filter(
          (node, index) => node.label !== before.nodes[index]?.label,
        ).length,
        initializedWeights: result.graph.edges.filter(
          (edge, index) => edge.weight !== before.edges[index]?.weight,
        ).length,
      };
    },
  };
}

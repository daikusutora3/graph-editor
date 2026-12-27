import { updateSettingsCommand } from "../core/graph/graph-intents";
import type { GraphSettings } from "../core/graph/model";
import { graphAtom } from "../shell/state/graph-atoms";
import { executeCommandAtom } from "../shell/state/history-atoms";
import {
  defineToolInput,
  staleRevision,
  expectedRevisionSchema,
  fail,
  isRecord,
} from "./tool-primitives";
import { commandResult, editCancelled } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export function createSettingsTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  const { inputSchema, hasValidKeys } = defineToolInput(
    {
      directed: { type: "boolean", description: "Show directed edges." },
      weighted: {
        type: "boolean",
        description: "Show edge weights; disabling preserves stored weights.",
      },
      indexBase: {
        type: "integer",
        enum: [0, 1],
        description: "Numbering base; changing this can relabel numeric nodes.",
      },
      snapToGrid: { type: "boolean" },
      showNodeLabels: { type: "boolean" },
      expectedRevision: expectedRevisionSchema,
    },
    ["expectedRevision"],
  );
  return {
    name: "update_graph_settings",
    description:
      "Change graph direction, weights, index base, grid snapping or label visibility. Changing indexBase can relabel numeric nodes. Enabling weights fills missing weights with 1. Undo is available.",
    inputSchema,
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
      if (!hasValidKeys(input) || typeof input.expectedRevision !== "string")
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
        return staleRevision("changing settings");
      if (options?.signal.aborted) return editCancelled();
      const before = store.get(graphAtom);
      const result = store.set(
        executeCommandAtom,
        updateSettingsCommand(patch),
      );
      return commandResult({ revision }, result, (after) => ({
        settings: after.settings,
        relabeledNodes: after.nodes.filter(
          (node, index) => node.label !== before.nodes[index]?.label,
        ).length,
        initializedWeights: after.edges.filter(
          (edge, index) => edge.weight !== before.edges[index]?.weight,
        ).length,
      }));
    },
  };
}

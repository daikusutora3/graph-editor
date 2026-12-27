import { graphAtom } from "../shell/state/graph-atoms";
import {
  canRedoAtom,
  canUndoAtom,
  redoAtom,
  undoAtom,
} from "../shell/state/history-atoms";
import { fail, isRecord, hasOnly } from "./tool-primitives";
import { editCancelled } from "./tool-execution";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export function createHistoryTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "edit_history",
    description:
      "Undo or redo the most recent editor change, including a change made by the user. Read the current revision before acting. History is available only during the current editor session.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["undo", "redo"],
          description:
            "Undo the most recent change or redo the last undone change.",
        },
        expectedRevision: {
          type: "string",
          description:
            "Current graph revision obtained from a graph read tool.",
        },
      },
      required: ["action", "expectedRevision"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: false },
    execute: async (input, options) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, ["action", "expectedRevision"]) ||
        (input.action !== "undo" && input.action !== "redo") ||
        typeof input.expectedRevision !== "string"
      ) {
        return fail(
          "invalid-input",
          "Provide undo or redo and the current graph revision.",
        );
      }
      if (input.expectedRevision !== revision()) {
        return fail(
          "stale-revision",
          "The graph changed. Read it again before changing history.",
        );
      }
      if (options?.signal.aborted) {
        return editCancelled();
      }
      const available = store.get(
        input.action === "undo" ? canUndoAtom : canRedoAtom,
      );
      if (!available) {
        return fail(
          "history-unavailable",
          `There is no change to ${input.action} in this editor session.`,
        );
      }
      const before = store.get(graphAtom);
      try {
        store.set(input.action === "undo" ? undoAtom : redoAtom);
      } catch {
        return fail(
          "history-failed",
          "History could not be applied. Read the graph before retrying.",
        );
      }
      if (store.get(graphAtom) === before) {
        return fail(
          "history-unavailable",
          "History no longer matches the current graph. Read it again before editing.",
        );
      }
      return { ok: true, action: input.action, revision: revision() };
    },
  };
}

import {
  GRAPH_MAX_INPUT_CHARS,
  GRAPH_MAX_JSON_CHARS,
} from "../core/graph/graph-limits";
import { evaluateGraphInput } from "../io/import-graph";
import { replaceGraphModelAtom } from "../shell/state/editor-actions";
import { graphAtom } from "../shell/state/graph-atoms";
import { fail, hasOnly, isRecord } from "./tool-primitives";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

const importFormats = [
  "json",
  "contest-edge-list",
  "tree-edge-list",
  "parent-list",
  "weighted-parent-list",
  "edge-pairs",
  "adjacency-list",
  "adjacency-matrix",
] as const;
type ExplicitImportFormat = (typeof importFormats)[number];

export function createReplaceGraphTool({
  store,
  revision,
  requestFit,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "replace_graph",
    description:
      "Replace the entire graph from explicitly formatted input, preserving current settings for text input. Read the revision with get_graph_summary first. Changes affect the editor, can be undone in this session, and save asynchronously; incomplete imports are rejected.",
    inputSchema: {
      type: "object",
      properties: {
        input: {
          type: "string",
          description: "Complete graph data in the specified format.",
        },
        format: {
          type: "string",
          enum: importFormats,
          description:
            "The input format; json accepts the JSON from get_graph.",
        },
        expectedRevision: {
          type: "string",
          description: "Revision from the latest graph read.",
        },
        directed: {
          type: "boolean",
          description: "Use directed edges for text formats.",
        },
        weighted: {
          type: "boolean",
          description: "Use edge weights for text formats.",
        },
        indexBase: {
          type: "integer",
          enum: [0, 1],
          description: "Default node numbering base for text formats.",
        },
      },
      required: ["input", "format", "expectedRevision"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      untrustedContentHint: true,
      consequentialHint: true,
    },
    execute: async (input, options) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, [
          "input",
          "format",
          "expectedRevision",
          "directed",
          "weighted",
          "indexBase",
        ]) ||
        typeof input.input !== "string" ||
        typeof input.format !== "string" ||
        !importFormats.includes(input.format as ExplicitImportFormat) ||
        typeof input.expectedRevision !== "string" ||
        (input.directed !== undefined && typeof input.directed !== "boolean") ||
        (input.weighted !== undefined && typeof input.weighted !== "boolean") ||
        (input.indexBase !== undefined &&
          input.indexBase !== 0 &&
          input.indexBase !== 1) ||
        (input.format === "json" &&
          (input.directed !== undefined ||
            input.weighted !== undefined ||
            input.indexBase !== undefined))
      ) {
        return fail(
          "invalid-input",
          "Provide input, an explicit supported format, and the current revision. Text-format settings cannot be used with JSON.",
        );
      }
      if (
        input.input.length >
        (input.format === "json" ? GRAPH_MAX_JSON_CHARS : GRAPH_MAX_INPUT_CHARS)
      ) {
        return fail("input-limit", "The input exceeds the graph size limit.");
      }
      if (input.expectedRevision !== revision()) {
        return fail(
          "stale-revision",
          "The graph has changed. Read it again before replacing it.",
        );
      }
      let result;
      try {
        result = evaluateGraphInput(input.input, {
          ...(input.format === "json" ? {} : store.get(graphAtom).settings),
          format: input.format as ExplicitImportFormat,
          ...(input.directed === undefined
            ? {}
            : { directed: input.directed as boolean }),
          ...(input.weighted === undefined
            ? {}
            : { weighted: input.weighted as boolean }),
          ...(input.indexBase === undefined
            ? {}
            : { indexBase: input.indexBase as 0 | 1 }),
        }).result;
      } catch {
        return fail(
          "import-failed",
          "The input could not be imported. The graph was not changed.",
        );
      }
      if (
        result.status !== "success" &&
        !(result.status === "empty" && input.format === "json")
      ) {
        return {
          ...fail(
            "import-failed",
            "The input could not be imported completely. The graph was not changed.",
          ),
          warnings: result.warnings,
        };
      }
      if (options?.signal.aborted)
        return fail(
          "cancelled",
          "The operation was cancelled before the graph changed.",
        );
      try {
        const outcome = store.set(replaceGraphModelAtom, result.model);
        if (outcome.status === "rejected")
          return fail(outcome.reason, outcome.message);
        let fitRequested = false;
        if (outcome.status === "applied") {
          try {
            requestFit(outcome.graph);
            fitRequested = true;
          } catch {
            // The graph was already committed, even if the viewport could not be adjusted.
          }
        }
        return {
          ok: true,
          status: outcome.status,
          revision: revision(),
          nodeCount: outcome.graph.nodes.length,
          edgeCount: outcome.graph.edges.length,
          fitRequested,
        };
      } catch {
        return fail(
          "operation-failed",
          "The operation failed. Read the current graph before retrying.",
        );
      }
    },
  };
}

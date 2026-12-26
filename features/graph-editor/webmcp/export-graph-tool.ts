import { exportGraph, type GraphExportFormat } from "../io/export-graph";
import { graphAtom } from "../shell/state/graph-atoms";
import { getExportNodeEntries } from "../io/export-node-labels";
import { fail, hasOnly, isRecord } from "./tool-primitives";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";
import { OUTPUT_LIMIT } from "./tool-execution";

const exportFormats = [
  "json",
  "edge-list",
  "adjacency-list",
  "adjacency-matrix",
  "tikz",
] as const;

export function createExportGraphTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "get_graph",
    description:
      "Export the complete graph as text. For editing, use get_graph_summary or find_graph_elements. Large exports are limited unless allowLargeOutput is explicitly true; use it only when the complete export is needed. JSON preserves all fields. Numeric formats may renumber node labels.",
    inputSchema: {
      type: "object",
      properties: {
        format: {
          type: "string",
          enum: exportFormats,
          description: "Output format; defaults to json.",
        },
        allowLargeOutput: {
          type: "boolean",
          description:
            "Allow a full response over 16,000 characters when a complete export is needed. Defaults to false.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async (input) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, ["format", "allowLargeOutput"]) ||
        (input.allowLargeOutput !== undefined &&
          typeof input.allowLargeOutput !== "boolean") ||
        (input.format !== undefined &&
          (typeof input.format !== "string" ||
            !exportFormats.includes(input.format as GraphExportFormat)))
      ) {
        return fail("invalid-input", "Choose a supported export format.");
      }
      try {
        const format = (input.format ?? "json") as GraphExportFormat;
        const graph = store.get(graphAtom);
        const numericFormat = [
          "edge-list",
          "adjacency-list",
          "adjacency-matrix",
        ].includes(format);
        const output = {
          ok: true,
          revision: revision(),
          format,
          graph: exportGraph(graph, format),
          ...(numericFormat
            ? {
                nodeLabelsRenumbered: getExportNodeEntries(graph).some(
                  ({ node, label }) => node.label !== String(label),
                ),
              }
            : {}),
        };
        const outputChars = JSON.stringify(output).length;
        if (outputChars > OUTPUT_LIMIT && input.allowLargeOutput !== true)
          return {
            ...fail(
              "output-too-large",
              "The complete export exceeds the response limit. Use get_graph_summary or find_graph_elements to inspect only what you need; set allowLargeOutput to true only when the full export is needed.",
            ),
            revision: revision(),
            outputChars,
          };
        return output;
      } catch {
        return fail(
          "export-failed",
          "The graph cannot be exported in this format without losing information or exceeding the export limit. Try JSON.",
        );
      }
    },
  };
}

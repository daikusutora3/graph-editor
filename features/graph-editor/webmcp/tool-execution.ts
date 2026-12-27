import type { GraphModel } from "../core/graph/model";
import { getStorageSnapshot } from "../adapters/browser/stored-graph";
import { getGraphStorageContext } from "../adapters/browser/graph-storage-context";
import type { CommandResult } from "../shell/state/history-atoms";
import { fail, isRecord, staleRevision } from "./tool-primitives";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";

export const OUTPUT_LIMIT = 16_000;

export function editCancelled() {
  return fail(
    "cancelled",
    "The operation was cancelled before the graph changed.",
  );
}

export function checkBatchRevisions(
  input: Record<string, unknown>,
  { revision, selectionRevision }: WebMcpToolContext,
  action: string,
  selectionAction: string,
) {
  if (input.expectedRevision !== revision()) return staleRevision(action);
  if (
    input.expectedSelectionRevision !== undefined &&
    input.expectedSelectionRevision !== selectionRevision()
  )
    return fail(
      "stale-selection",
      `The selection changed. Read the current graph summary before ${selectionAction}.`,
    );
}

export function commandResult(
  {
    revision,
    selectionRevision,
  }: {
    revision: () => string;
    selectionRevision?: () => string;
  },
  result: CommandResult,
  details: (after: GraphModel) => Record<string, unknown>,
) {
  if (result.status === "rejected") return fail(result.reason, result.message);
  const fields = details(result.graph);
  return {
    ok: true,
    status: result.status,
    revision: revision(),
    ...(selectionRevision && { selectionRevision: selectionRevision() }),
    ...fields,
  };
}

// Fitting is best effort. The edit has already committed.
export function tryRequestFit(
  requestFit: WebMcpToolContext["requestFit"],
  graph: GraphModel,
) {
  try {
    requestFit(graph);
    return true;
  } catch {
    return false;
  }
}

export function graphStorageState() {
  return {
    status: getStorageSnapshot().status,
    scope: getGraphStorageContext().kind,
  };
}

export function bindToolToSession(
  tool: WebMcpTool,
  sessionSignal: AbortSignal,
  revision: () => string,
): WebMcpTool {
  const tracksGraphStorage =
    !tool.annotations.readOnlyHint && tool.name !== "select_graph_elements";
  return {
    ...tool,
    description: tracksGraphStorage
      ? `${tool.description} Saving is asynchronous; check storage.status.`
      : tool.description,
    execute: async (input, options) => {
      const signal = options?.signal
        ? AbortSignal.any([sessionSignal, options.signal])
        : sessionSignal;
      if (signal.aborted)
        return fail("cancelled", "The operation was cancelled.");
      const result = await tool.execute(input, { signal });
      if (tracksGraphStorage && isRecord(result) && result.ok === true) {
        const storage = graphStorageState();
        const output = { ...result, storage };
        if (JSON.stringify(output).length > OUTPUT_LIMIT) {
          return {
            ok: true,
            ...(typeof result.status === "string"
              ? { status: result.status }
              : {}),
            revision: revision(),
            storage,
            outputTruncated: true,
            message:
              "The operation completed, but its result exceeded the response limit. Inspect the graph for details.",
          };
        }
        return output;
      }
      if (
        !tool.annotations.readOnlyHint &&
        isRecord(result) &&
        JSON.stringify(result).length > OUTPUT_LIMIT
      )
        return fail(
          "operation-failed",
          "The operation failed and the error details exceeded the response limit. Inspect the graph and input before retrying.",
        );
      return result;
    },
  };
}

import { createToolPage, hasValidPage, MAX_PAGE_SIZE } from "./tool-pages";
import type { GraphModel } from "../core/graph/model";
import { graphAtom } from "../shell/state/graph-atoms";
import { selectionAtom } from "../shell/state/editor-atoms";
import { historyAtom, futureAtom } from "../shell/state/history-atoms";
import { fail, hasOnly, isRecord } from "./tool-primitives";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";
import { OUTPUT_LIMIT, graphStorageState } from "./tool-execution";

const SELECTION_ID_LIMIT = 1_000;

function boundedSelectionIds(ids: string[]) {
  const result: string[] = [];
  for (const id of ids.slice(0, 10)) {
    if (JSON.stringify([...result, id]).length > SELECTION_ID_LIMIT) break;
    result.push(id);
  }
  return { ids: result, truncated: result.length < ids.length };
}

export function createGraphSummaryTool({
  store,
  revision,
  selectionRevision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "get_graph_summary",
    description:
      "Inspect the graph before editing: obtain revision, counts, settings, selection, history and save status. Browse pages, or use find_graph_elements for specific nodes and edges. Pass expectedRevision to keep pages consistent. Selection has its own revision, independent of the graph revision.",
    inputSchema: {
      type: "object",
      properties: {
        section: {
          type: "string",
          enum: ["summary", "nodes", "edges"],
          description: "Summary by default; nodes or edges lists elements.",
        },
        offset: {
          type: "integer",
          minimum: 0,
          description: "Zero-based offset for nodes or edges; defaults to 0.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_PAGE_SIZE,
          description: "Maximum elements per page; defaults to 10.",
        },
        expectedRevision: {
          type: "string",
          description:
            "Revision from the first page; prevents mixing pages after edits.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async (input) => {
      if (
        !isRecord(input) ||
        !hasOnly(input, ["section", "offset", "limit", "expectedRevision"]) ||
        (input.section !== undefined &&
          !["summary", "nodes", "edges"].includes(input.section as string)) ||
        !hasValidPage(input)
      ) {
        return fail(
          "invalid-input",
          "Choose summary, nodes, or edges, an offset of at least 0, and a limit from 1 to 10.",
        );
      }
      if (
        input.expectedRevision !== undefined &&
        input.expectedRevision !== revision()
      ) {
        return fail(
          "stale-revision",
          "The graph changed. Read the first page again before continuing.",
        );
      }
      const graph = store.get(graphAtom);
      const selection = store.get(selectionAtom);
      const selectedNodes = boundedSelectionIds(selection.nodeIds);
      const selectedEdges = boundedSelectionIds(selection.edgeIds);
      const history = store.get(historyAtom);
      const future = store.get(futureAtom);
      const section = input.section ?? "summary";
      const base = {
        ok: true,
        revision: revision(),
        nodeCount: graph.nodes.length,
        edgeCount: graph.edges.length,
        settings: graph.settings,
        selection: {
          revision: selectionRevision(),
          nodeCount: selection.nodeIds.length,
          edgeCount: selection.edgeIds.length,
          nodeIds: selectedNodes.ids,
          edgeIds: selectedEdges.ids,
          nodeIdsTruncated: selectedNodes.truncated,
          edgeIdsTruncated: selectedEdges.truncated,
        },
        storage: graphStorageState(),
        history: {
          canUndo: history.length > 0,
          canRedo: future.length > 0,
          undoLabel: history.at(-1)?.label ?? null,
          redoLabel: future[0]?.label ?? null,
        },
      };
      if (section === "summary") return base;
      const offset = input.offset ?? 0;
      const limit = input.limit ?? MAX_PAGE_SIZE;
      const all = section === "nodes" ? graph.nodes : graph.edges;
      const page = createToolPage<
        GraphModel["nodes"][number] | GraphModel["edges"][number]
      >({ ...base, section }, offset, all.length, OUTPUT_LIMIT);
      for (const item of all.slice(offset, offset + limit)) {
        if (!page.append(item)) {
          if (page.result().items.length === 0)
            return {
              ...fail(
                "output-too-large",
                "One element exceeds the response limit. Use an explicit full export if its complete contents are needed.",
              ),
              revision: revision(),
            };
          break;
        }
      }
      return page.result();
    },
  };
}

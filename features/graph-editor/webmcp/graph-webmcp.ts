import { graphAtom } from "../shell/state/graph-atoms";
import { selectionAtom } from "../shell/state/editor-atoms";
import { createAddNodeTool } from "./add-node-tool";
import { createAddElementsTool } from "./add-elements-tool";
import { createBatchEditTool } from "./batch-edit-tool";
import { createBatchDeleteTool } from "./batch-delete-tool";
import { createAddEdgeTool } from "./add-edge-tool";
import { createHistoryTool } from "./history-tool";
import { createFindElementsTool } from "./find-elements-tool";
import { createIncidentEdgesTool } from "./incident-edges-tool";
import { createFilterSelectionTool } from "./filter-selection-tool";
import { createRelativeLayoutTool } from "./relative-layout-tool";
import { createReverseEdgesTool } from "./reverse-edges-tool";
import { createLayoutTool } from "./layout-tool";
import { createSettingsTool } from "./settings-tool";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";
import { createGraphSummaryTool } from "./graph-summary-tool";
import { createExportGraphTool } from "./export-graph-tool";
import { createReplaceGraphTool } from "./replace-graph-tool";
import { bindToolToSession } from "./tool-execution";

export type GraphModelContext = {
  registerTool: (
    tool: WebMcpTool,
    options: { signal: AbortSignal },
  ) => Promise<unknown>;
};

/** Register tools for one mounted editor. The returned function removes them. */
export function registerGraphWebMcp(
  modelContext: GraphModelContext,
  store: WebMcpToolContext["store"],
  requestFit: WebMcpToolContext["requestFit"],
) {
  const controller = new AbortController();
  const session = crypto.randomUUID();
  let sequence = 0;
  let selectionSequence = 0;
  const revision = () => `${session}:${sequence}`;
  const selectionRevision = () => `${session}:selection:${selectionSequence}`;
  const unsubscribeGraph = store.sub(graphAtom, () => {
    sequence += 1;
  });
  const unsubscribeSelection = store.sub(selectionAtom, () => {
    selectionSequence += 1;
  });
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    unsubscribeGraph();
    unsubscribeSelection();
  };

  const toolContext = { store, revision, selectionRevision, requestFit };
  const tools = [
    createGraphSummaryTool(toolContext),
    createExportGraphTool(toolContext),
    createReplaceGraphTool(toolContext),
    createAddNodeTool(toolContext),
    createAddElementsTool(toolContext),
    createAddEdgeTool(toolContext),
    createLayoutTool(toolContext),
    createSettingsTool(toolContext),
    createHistoryTool(toolContext),
    createFindElementsTool(toolContext),
    createIncidentEdgesTool(toolContext),
    createFilterSelectionTool(toolContext),
    createRelativeLayoutTool(toolContext),
    createReverseEdgesTool(toolContext),
    createBatchEditTool(toolContext),
    createBatchDeleteTool(toolContext),
  ];

  for (const tool of tools) {
    const registeredTool = bindToolToSession(tool, controller.signal, revision);
    Promise.resolve()
      .then(() => {
        if (!controller.signal.aborted)
          return modelContext.registerTool(registeredTool, {
            signal: controller.signal,
          });
      })
      .catch(dispose);
  }
  return dispose;
}

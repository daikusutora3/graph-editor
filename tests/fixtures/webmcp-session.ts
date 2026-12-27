import assert from "node:assert/strict";
import { createStore } from "jotai/vanilla";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  historyAtom,
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import {
  registerGraphWebMcp,
  type GraphModelContext,
} from "@/features/graph-editor/webmcp/graph-webmcp";
import type {
  WebMcpTool,
  WebMcpToolContext,
} from "@/features/graph-editor/webmcp/webmcp-types";

export type ToolResult = {
  ok: boolean;
  code?: string;
  revision?: string;
  [key: string]: unknown;
};

export async function executeTool(
  tool: WebMcpTool,
  input: unknown,
  signal?: AbortSignal,
) {
  return (await tool.execute(
    input,
    signal ? { signal } : undefined,
  )) as ToolResult;
}

// Read at call time and let tests supply an explicitly stale revision.
export function editWithRevision(tool: WebMcpTool, revision: () => string) {
  return (input: Record<string, unknown>, signal?: AbortSignal) =>
    executeTool(tool, { expectedRevision: revision(), ...input }, signal);
}

export function assertSingleHistoryStep(
  store: WebMcpToolContext["store"],
  before: GraphModel,
) {
  const after = structuredClone(store.get(graphAtom));
  assert.equal(store.get(historyAtom).length, 1);
  store.set(undoAtom);
  assert.deepEqual(store.get(graphAtom), before);
  store.set(redoAtom);
  assert.deepEqual(store.get(graphAtom), after);
}

// Direct tool tests exercise the handler's own cancellation and revision checks.
export function createToolContext(initial?: GraphModel): WebMcpToolContext {
  const store = createStore();
  let graphRevision = 0;
  let selectionRevision = 0;
  store.sub(graphAtom, () => graphRevision++);
  store.sub(selectionAtom, () => selectionRevision++);
  if (initial) store.set(syncExternalGraphAtom, structuredClone(initial));
  return {
    store,
    revision: () => String(graphRevision),
    selectionRevision: () => String(selectionRevision),
    requestFit() {},
  };
}

export async function createWebMcpSession(
  initial?: GraphModel,
  requestFit: (graph: GraphModel) => void = () => {},
) {
  const tools = new Map<string, WebMcpTool>();
  const context: GraphModelContext = {
    async registerTool(tool, { signal }) {
      assert.equal(signal.aborted, false);
      assert.equal(tools.has(tool.name), false);
      tools.set(tool.name, tool);
      signal.addEventListener("abort", () => tools.delete(tool.name), {
        once: true,
      });
    },
  };
  const store = createStore();

  const dispose = registerGraphWebMcp(context, store, requestFit);
  await Promise.resolve();
  if (initial) store.set(syncExternalGraphAtom, structuredClone(initial));

  function getTool(name: string) {
    const found = tools.get(name);
    assert(found, `Expected registered WebMCP tool ${name}`);
    return found;
  }
  function call(name: string, input: unknown, signal?: AbortSignal) {
    return executeTool(getTool(name), input, signal);
  }
  const read = async () =>
    (await call("get_graph", {})) as ToolResult & {
      revision: string;
      graph: string;
    };

  async function summary() {
    const result = (await call("get_graph_summary", {})) as ToolResult & {
      revision: string;
      selection: {
        revision: string;
        nodeCount: number;
        edgeCount: number;
        nodeIdsTruncated: boolean;
        edgeIdsTruncated: boolean;
      };
      history: {
        canUndo: boolean;
        canRedo: boolean;
        undoLabel: string | null;
        redoLabel: string | null;
      };
    };
    assert.equal(result.ok, true);
    assert.equal(typeof result.revision, "string");
    assert.equal(typeof result.selection.revision, "string");
    return result;
  }
  async function revision() {
    return (await summary()).revision;
  }
  async function selectionRevisions() {
    const result = await summary();
    return {
      expectedRevision: result.revision,
      expectedSelectionRevision: result.selection.revision,
    };
  }
  async function install(model: GraphModel) {
    const result = await call("replace_graph", {
      input: serializeGraphModel(model),
      format: "json",
      expectedRevision: (await read()).revision,
    });
    assert.equal(result.ok, true);
    assert.equal(typeof result.revision, "string");
    return result.revision as string;
  }
  return {
    store,
    tools,
    context,
    dispose,
    call,
    read,
    summary,
    revision,
    selectionRevisions,
    install,
    getTool,
  };
}

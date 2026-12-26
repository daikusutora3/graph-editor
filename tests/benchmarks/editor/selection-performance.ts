import assert from "node:assert/strict";
import { createStore } from "jotai/vanilla";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SelectionActionBar } from "@/features/graph-editor/canvas/SelectionActionBar";
import { resolveSelectionActions } from "@/features/graph-editor/canvas/selection-actions";
import { selectionColorCommand } from "@/features/graph-editor/canvas/selection-color-actions";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_NODES,
} from "@/features/graph-editor/core/graph/graph-limits";
import { I18nProvider } from "@/features/graph-editor/i18n/I18nProvider";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { selectionAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import { pruneSelectionForGraph } from "@/features/graph-editor/shell/state/editor-selection";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  historyAtom,
} from "@/features/graph-editor/shell/state/history-atoms";

const graph = {
  ...createEmptyGraphModel({ directed: true, allowMultiEdges: true }),
  nodes: Array.from({ length: GRAPH_MAX_NODES }, (_, i) => ({
    id: `n${i}`,
    order: i,
    label: `${i}`,
    x: i,
    y: 0,
  })),
  edges: Array.from({ length: GRAPH_MAX_EDGES }, (_, i) => ({
    id: `e${i}`,
    source: `n${i % GRAPH_MAX_NODES}`,
    target: `n${(i + 1) % GRAPH_MAX_NODES}`,
  })),
};
const selection = {
  nodeIds: graph.nodes.map((node) => node.id),
  edgeIds: graph.edges.map((edge) => edge.id),
};
const noOp = () => {};

const reduced = {
  ...graph,
  nodes: graph.nodes.slice(1),
  edges: graph.edges.filter(
    (edge) => edge.source !== "n0" && edge.target !== "n0",
  ),
};
for (const [name, model] of [
  ["unchanged", graph],
  ["after deletion", reduced],
] as const) {
  measure(`prune selection / ${name}`, () => {
    const next = pruneSelectionForGraph(selection, model);
    return next.nodeIds.length + next.edgeIds.length;
  });
}

const store = createStore();
store.set(syncExternalGraphAtom, graph);
store.set(selectionAtom, selection);
measure("set selection color / nodes and edges", () => {
  const color =
    store.get(graphAtom).nodes[0]?.color === "green" ? "blue" : "green";
  const command = selectionColorCommand(
    store.get(selectionAtom),
    "mixed",
    color,
  );
  const result = store.set(executeCommandAtom, command);
  assert.equal(result.status, "applied");
  return store.get(historyAtom).length;
});
measure(
  "selection actions / production",
  () => resolveSelectionActions(graph, selection, messagesByLocale.en).length,
);
measure(
  "selection toolbar / production render",
  () =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        null,
        createElement(SelectionActionBar, {
          graph,
          selection,
          layout: "desktop",
          onSetSelectionColor: noOp,
          onReverseEdges: noOp,
          onResetEdgeCurve: noOp,
          onEditSelectedNode: noOp,
          onEditSelectedEdge: noOp,
          onDeleteSelection: noOp,
        }),
      ),
    ).length,
);

function measure(name: string, run: () => number) {
  for (let i = 0; i < 3; i += 1) run();
  const times: number[] = [];
  let result = 0;
  for (let i = 0; i < 8; i += 1) {
    const start = performance.now();
    result = run();
    times.push(performance.now() - start);
  }
  console.log(
    JSON.stringify({
      name,
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      meanMs: times.reduce((sum, value) => sum + value, 0) / times.length,
      maxMs: Math.max(...times),
      result,
    }),
  );
}

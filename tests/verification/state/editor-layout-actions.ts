import { createStore } from "jotai/vanilla";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  addNodeCommand,
  replaceModelCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import {
  applyManualLayoutAtom,
  layoutPendingAtom,
  clearGraphAtom,
  replaceGraphModelAtom,
} from "@/features/graph-editor/shell/state/editor-actions";
import {
  edgeDraftAtom,
  editorModeAtom,
  selectionAtom,
} from "@/features/graph-editor/shell/state/editor-atoms";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  historyAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { createVerification } from "../assertions";
import { createEditorGraph } from "@/tests/fixtures/editor-graph";

const { expect, finish } = createVerification("Editor layout and mode");

const store = createStore();
const model = createEditorGraph();

store.set(selectionAtom, { nodeIds: ["a"], edgeIds: ["ab"] });
store.set(edgeDraftAtom, "a");
store.set(editorModeAtom, "edge");
store.set(replaceGraphModelAtom, model);

expect(
  store.get(graphAtom).nodes.length === 2,
  "replace action should set graph",
);
expect(
  store.get(editorModeAtom) === "select",
  "replace action should restore select mode",
);
expect(
  store.get(selectionAtom).nodeIds.length === 0 &&
    store.get(selectionAtom).edgeIds.length === 0,
  "replace action should clear selection",
);
expect(
  store.get(edgeDraftAtom) == null,
  "replace action should clear edge draft",
);

store.set(editorModeAtom, "node");
expect(store.get(editorModeAtom) === "node", "mode action should set mode");

store.set(applyManualLayoutAtom, "line");
expect(
  store.get(graphAtom).nodes.some((node) => node.x !== 0),
  "layout action should move nodes",
);

store.set(clearGraphAtom);
expect(
  store.get(graphAtom).nodes.length === 0,
  "clear action should clear graph",
);
expect(
  store.get(editorModeAtom) === "select",
  "clear action should restore select mode",
);

const layoutBefore = store.get(graphAtom);
const spreadTask = store.set(applyManualLayoutAtom, "spread");
const spreadResult = await spreadTask;
expect(
  spreadResult.status !== "rejected" &&
    spreadResult.graph === store.get(graphAtom),
  "spread exposes committed graph result",
);
const staleStore = createStore();
staleStore.set(
  executeCommandAtom,
  replaceModelCommand({
    ...layoutBefore,
    nodes: Array.from({ length: 200 }, (_, order) => ({
      id: `n${order}`,
      order,
      label: `${order}`,
      x: 0,
      y: 0,
    })),
    edges: [],
  }),
);
const pendingLayout = staleStore.set(applyManualLayoutAtom, "spread");
staleStore.set(executeCommandAtom, replaceModelCommand(layoutBefore));
const newGraph = staleStore.get(graphAtom),
  newHistory = staleStore.get(historyAtom);
expect(
  (await pendingLayout).status === "rejected",
  "superseded overlap calculation is discarded",
);
expect(
  staleStore.get(graphAtom) === newGraph &&
    staleStore.get(historyAtom) === newHistory,
  "stale layout cannot change graph or history",
);

const forceGraph = {
  ...createEmptyGraphModel(),
  nodes: Array.from({ length: 100 }, (_, order) => ({
    id: `n${order}`,
    order,
    label: `${order}`,
    x: order * 90,
    y: 0,
  })),
  edges: Array.from({ length: 99 }, (_, order) => ({
    id: `e${order}`,
    source: `n${order}`,
    target: `n${order + 1}`,
  })),
};
const forceStore = createStore();
forceStore.set(executeCommandAtom, replaceModelCommand(forceGraph));
const beforeForce = forceStore.get(graphAtom);
const beforeForceHistory = forceStore.get(historyAtom);
let inputHandled = false;
const inputTask = new Promise<void>((resolve) => {
  setTimeout(() => {
    inputHandled = true;
    resolve();
  }, 0);
});
const pendingForce = forceStore.set(applyManualLayoutAtom, "force");
expect(
  forceStore.get(graphAtom) === beforeForce &&
    forceStore.get(historyAtom) === beforeForceHistory &&
    forceStore.get(layoutPendingAtom),
  "force calculation keeps intermediate positions out of graph and history",
);
await inputTask;
expect(
  inputHandled && forceStore.get(graphAtom) === beforeForce,
  "input work can run while force layout is pending",
);
const forceResult = await pendingForce;
expect(
  forceResult.status === "applied" &&
    forceStore.get(historyAtom).length === beforeForceHistory.length + 1 &&
    !forceStore.get(layoutPendingAtom),
  "force layout commits one completed undoable command",
);
forceStore.set(undoAtom);
expect(
  JSON.stringify(forceStore.get(graphAtom)) === JSON.stringify(beforeForce),
  "completed force layout can be undone without intermediate states",
);

const supersededForce = forceStore.set(applyManualLayoutAtom, "force");
forceStore.set(executeCommandAtom, addNodeCommand({ id: "force-new-node" }));
const newerForceGraph = forceStore.get(graphAtom);
const newerForceHistory = forceStore.get(historyAtom);
expect(
  (await supersededForce).status === "rejected" &&
    forceStore.get(graphAtom) === newerForceGraph &&
    forceStore.get(historyAtom) === newerForceHistory,
  "editing during force work cancels it without overwriting newer content",
);

const replacedForce = forceStore.set(applyManualLayoutAtom, "force");
forceStore.set(applyManualLayoutAtom, "line");
const lineGraph = forceStore.get(graphAtom);
const lineHistory = forceStore.get(historyAtom);
expect(
  (await replacedForce).status === "rejected" &&
    forceStore.get(graphAtom) === lineGraph &&
    forceStore.get(historyAtom) === lineHistory,
  "a newer layout supersedes force work without a later stale commit",
);

const revisedForce = forceStore.set(applyManualLayoutAtom, "force");
forceStore.set(syncExternalGraphAtom, forceStore.get(graphAtom));
expect(
  (await revisedForce).status === "rejected",
  "an external revision change cancels pending work with the same graph object",
);

const firstForce = forceStore.set(applyManualLayoutAtom, "force");
const secondForce = forceStore.set(applyManualLayoutAtom, "force");
await firstForce;
expect(
  forceStore.get(layoutPendingAtom),
  "an older request cannot clear the newer layout's pending state",
);
await secondForce;
expect(
  !forceStore.get(layoutPendingAtom),
  "the latest layout clears pending state when it completes",
);

finish();

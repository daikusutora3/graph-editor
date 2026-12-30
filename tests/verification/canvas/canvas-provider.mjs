import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as React from "react";
import { installHookHarness } from "@/tests/fixtures/react-hook-harness.mjs";

const harness = installHookHarness();
const values = new Map();
const notifications = [];
mock.module("react", () => ({
  ...React,
  useContext: (context) => values.get(context.Provider),
  useSyncExternalStore(subscribe, read) {
    React.useEffect(
      () => subscribe(() => notifications.push(read())),
      [subscribe, read],
    );
    return read();
  },
}));
const {
  GraphCanvasProvider,
  useGraphCanvasApi,
  useGraphCanvasFitRequest,
  useGraphCanvasViewportSignature,
  useGraphCanvasExportScaleSignature,
  useRoutedGraph,
} = await import("@/features/graph-editor/canvas/GraphCanvasProvider");

function editor() {
  const provider = harness(() => GraphCanvasProvider({ children: null }));
  let active = false;
  const consumer = harness(function useCanvas() {
    return {
      api: useGraphCanvasApi(),
      fit: useGraphCanvasFitRequest(),
      viewport: useGraphCanvasViewportSignature(active),
      scale: useGraphCanvasExportScaleSignature(true),
      routed: useRoutedGraph(true),
    };
  });
  return {
    render(viewport = false) {
      active = viewport;
      values.clear();
      for (let el = provider.render(); el; el = el.props.children)
        values.set(el.type, el.props.value);
      return consumer.render();
    },
    unmount: () => consumer.unmount(),
  };
}

const first = editor();
const { api } = first.render();
const graph = { nodes: [], edges: [] };
const routed = { graph, routes: new Map() };
api.notifyViewportSignature("pan");
api.notifyExportScaleSignature("2");
api.notifyExportScaleSignature("2");
api.notifyRoutedGraph(routed);
assert.deepEqual(notifications, ["2", routed]);
assert.equal(first.render().viewport, "");

api.requestFit(graph, "added");
api.requestFit(graph, "uncovered");
api.completeFit(1);
assert.deepEqual(first.render().fit, { id: 2, graph, scope: "added" });
const other = editor();
const second = other.render(true);
assert.notEqual(second.api, api);
assert.equal(second.fit, null);
assert.equal(second.routed, null);
api.completeFit(2);
assert.deepEqual(first.render(true), {
  api,
  fit: null,
  viewport: "pan",
  scale: "2",
  routed,
});
first.unmount();
api.notifyViewportSignature("move");
api.notifyExportScaleSignature("3");
assert.equal(notifications.length, 2);
other.unmount();
console.log(
  "Independent canvas subscriptions and pending fit requests verified.",
);

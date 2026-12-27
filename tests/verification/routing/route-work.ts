import { defaultGraphSettings } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { estimateNodeWidth } from "@/features/graph-editor/core/graph/node-size";
import {
  createEdgeRoutingTask,
  edgeRoutingProgress,
  computeEdgeRouting,
} from "@/features/graph-editor/core/layout/edge-routing";
import { createVerification } from "../assertions";
import {
  finishTask,
  canonicalSignature,
  graphFixture,
  routingSignature,
} from "../../fixtures/route-examples";

const { expect, finish } = createVerification("Route work");

{
  const graph: GraphModel = {
    ...graphFixture([]),
    settings: { ...defaultGraphSettings, weighted: true },
    nodes: Array.from({ length: 21 }, (_, order) => ({
      id: `n${order}`,
      order,
      label: "wide label",
      x: (order % 4) * 20,
      y: Math.floor(order / 4) * 10,
    })),
    edges: Array.from({ length: 21 }, (_, index) => ({
      id: `e${index}`,
      source: `n${index}`,
      target: `n${index}`,
    })),
  };
  let routes = computeEdgeRouting(graph);
  // These are the visible sized loops after each original 25,000-unit pass.
  for (const count of [2, 5, 8, 11, 14, 17, 19, 21]) {
    expect(
      [...routes.values()].filter((route) => route.loopStepSizePx !== undefined)
        .length === count,
      `obstacle batching preserves the draft with ${count} sized loops`,
    );
    const pending = edgeRoutingProgress(routes).pendingEdgeIds;
    if (count === 21) expect(!pending.length, "the last loop pass completes");
    else
      routes = computeEdgeRouting(graph, {
        previousMeta: routes,
        rerouteEdgeIds: new Set(pending),
      });
  }
}

{
  const mixedBudget: GraphModel = {
    ...graphFixture([]),
    nodes: Array.from({ length: 50 }, (_, i) => [
      { id: `a${i}`, order: i * 2, label: "", x: 0, y: i * 200 },
      { id: `b${i}`, order: i * 2 + 1, label: "", x: 400, y: i * 200 },
    ]).flat(),
    edges: Array.from({ length: 50 }, (_, i) => [
      {
        id: `manual${i}`,
        source: `a${i}`,
        target: `b${i}`,
        label: "1",
        routing: { bowPx: 64, bowT: 0.5 },
      },
      { id: `automatic${i}`, source: `a${i}`, target: `b${i}`, label: "2" },
    ]).flat(),
  };
  let draft = computeEdgeRouting(mixedBudget, { mode: "parallel" });
  expect(
    edgeRoutingProgress(draft).pendingEdgeIds.length > 0,
    "mixed manual label work must keep the synchronous scoring budget without recursive fallback",
  );
  for (
    let pass = 0;
    pass < 50 && edgeRoutingProgress(draft).pendingEdgeIds.length;
    pass++
  ) {
    draft = computeEdgeRouting(mixedBudget, {
      mode: "parallel",
      previousMeta: draft,
      rerouteEdgeIds: new Set(edgeRoutingProgress(draft).pendingEdgeIds),
    });
  }
  const finished = finishTask(
    createEdgeRoutingTask(mixedBudget, { mode: "parallel" }),
  );
  expect(
    edgeRoutingProgress(draft).pendingEdgeIds.length === 0 &&
      canonicalSignature(draft) === canonicalSignature(finished),
    "mixed parallel draft continuation must finish exactly like the full generator",
  );
  expect(
    [...draft].every(
      ([id, route]) => route.bowPx === (id.startsWith("manual") ? 64 : 0),
    ),
    "budget completion must preserve all manual routes and separate the automatic labels",
  );
}

{
  const heavy: GraphModel = {
    ...graphFixture([]),
    settings: {
      ...defaultGraphSettings,
      weighted: true,
      allowMultiEdges: true,
      autoEdgeRouting: true,
    },
    nodes: Array.from({ length: 200 }, (_, order) => ({
      id: `n${order}`,
      label: String(order),
      order,
      x: (order % 15) * 90,
      y: Math.floor(order / 15) * 90,
    })),
    edges: Array.from({ length: 400 }, (_, index) => ({
      id: `e${index}`,
      source: `n${index % 200}`,
      target: `n${((index % 200) + 1 + ((index * 17) % 199)) % 200}`,
      weight: String(index % 10),
    })),
  };
  const saved = JSON.stringify(heavy);
  let draft = computeEdgeRouting(heavy);
  expect(
    edgeRoutingProgress(draft).pendingEdgeIds.length > 0,
    "synchronous quality routing should retain its work budget",
  );
  const complete = finishTask(
    createEdgeRoutingTask(heavy, {
      previousMeta: draft,
      rerouteEdgeIds: new Set(edgeRoutingProgress(draft).pendingEdgeIds),
    }),
  );
  expect(
    edgeRoutingProgress(complete).pendingEdgeIds.length === 0,
    "the resumed generator must finish all routing and final cleanup",
  );
  let synchronous = computeEdgeRouting(heavy);
  for (
    let pass = 0;
    pass < 100 && edgeRoutingProgress(synchronous).pendingEdgeIds.length;
    pass++
  )
    synchronous = computeEdgeRouting(heavy, {
      previousMeta: synchronous,
      rerouteEdgeIds: new Set(edgeRoutingProgress(synchronous).pendingEdgeIds),
    });
  expect(
    edgeRoutingProgress(synchronous).pendingEdgeIds.length === 0 &&
      canonicalSignature(synchronous) === canonicalSignature(complete),
    "synchronous budget chunks must resume the same canonical task",
  );
  expect(
    JSON.stringify(heavy) === saved,
    "routing scratch state must not enter the model",
  );
}

verifyRoutingGeometryWork();
verifyParallelRoutingHistoryWork();

function verifyRoutingGeometryWork() {
  const label = "長いラベル".repeat(20);
  let labelReads = 0;
  const graph: GraphModel = {
    ...graphFixture([]),
    nodes: Array.from({ length: 30 }, (_, index) => ({
      id: `n${index}`,
      order: index,
      get label() {
        labelReads++;
        return label;
      },
      x: (index % 10) * 90,
      y: Math.floor(index / 10) * 90,
    })),
    edges: Array.from({ length: 60 }, (_, index) => ({
      id: `e${index}`,
      source: `n${index % 30}`,
      target: `n${(index + 1) % 30}`,
    })),
  };
  const routes = computeEdgeRouting(graph);
  expect(
    labelReads <= graph.nodes.length * 4,
    "routing should read long node labels a bounded number of times per node",
  );
  const measured = {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      measuredWidth: estimateNodeWidth(label),
    })),
  };
  expect(
    routingSignature(routes) === routingSignature(computeEdgeRouting(measured)),
    "resolving geometry once should preserve routes with estimated node widths",
  );
  expect(
    graph.nodes.every((node) => !("measuredWidth" in node)),
    "routing should not add transient widths to the editable model",
  );
}

function verifyParallelRoutingHistoryWork() {
  const graph: GraphModel = {
    ...graphFixture([]),
    nodes: Array.from({ length: 40 }, (_, index) => ({
      id: `n${index}`,
      label: String(index),
      order: index,
      x: (index % 10) * 90,
      y: Math.floor(index / 10) * 90,
    })),
    edges: Array.from({ length: 200 }, (_, index) => ({
      id: `e${index}`,

      source: `n${index % 2 ? (index + 1) % 40 : index % 40}`,
      target: `n${index % 2 ? index % 40 : (index + 1) % 40}`,
    })),
  };
  const previousMeta = computeEdgeRouting(graph);
  const before = routingSignature(previousMeta);
  let fullMapReads = 0;
  const iterator = previousMeta[Symbol.iterator].bind(previousMeta);
  previousMeta[Symbol.iterator] = () => {
    fullMapReads++;
    return iterator();
  };
  computeEdgeRouting(graph, { previousMeta });
  expect(
    fullMapReads <= 1,
    "parallel routing should not copy the entire route history for each group",
  );
  expect(
    routingSignature(previousMeta) === before,
    "canonical orientation and lane centering should not mutate previous routes",
  );
}

finish();

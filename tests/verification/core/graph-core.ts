import { resolveInlineEditCommit } from "@/features/graph-editor/core/graph/inline-edit-commit";
import {
  createEdge,
  createEmptyGraphModel,
  createNode,
} from "@/features/graph-editor/core/graph/graph-factory";
import { filterAddableEdges } from "@/features/graph-editor/core/graph/edge-constraints";
import {
  addNodeCommand,
  addEdgeCommand,
  deleteSelectionCommand,
  reverseEdgesCommand,
  updateNodeCommand,
  updateSettingsCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import { reduceGraphIntent } from "@/features/graph-editor/core/graph/graph-reducer";
import { prepareGraphTransaction } from "@/features/graph-editor/core/graph/graph-transaction";
import {
  prepareGraphPatch,
  diffGraphModels,
} from "@/features/graph-editor/core/graph/graph-patch";
import {
  computeEdgeRouting,
  resolveRoutingMode,
} from "@/features/graph-editor/core/layout/edge-routing";
import {
  createCurveNodeDistance,
  reverseEdgeCurve,
  sampleEdgeCurve,
} from "@/features/graph-editor/core/layout/edge-route-geometry";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import type {
  GraphEdge,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import { horizontalPair, threeNodePath } from "../../fixtures/editor-graph";

const { expect, finish } = createVerification("Graph core");

const plainNode = createNode({ id: "v", order: 0, label: "", color: "paper" });
const plainEdge = createEdge({
  id: "loop",
  source: "v",
  target: "v",
  weight: "0",
  label: "",
  color: "paper",
});
expect(
  plainNode.label === "" &&
    !("color" in plainNode) &&
    plainEdge.label === "" &&
    plainEdge.weight === "0" &&
    !("color" in plainEdge) &&
    !("routing" in plainEdge),
  "new graph elements preserve empty labels, omitting default colors and unset optional fields",
);

const validEdgeList = evaluateGraphInput("0 1\n1 2", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  validEdgeList.model.nodes.length > 0 || validEdgeList.model.edges.length > 0,
  "valid edge list should produce graph content",
);

const structuredEdgeList = evaluateGraphInput("3 2\n0 1\n1 2", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  structuredEdgeList.formatKind === "contest-edge-list",
  "N M header input should keep structured edge-list precedence",
);
expect(
  structuredEdgeList.model.nodes.length === 3 &&
    structuredEdgeList.model.edges.length === 2,
  "structured edge-list input should honor declared node and edge counts",
);

const adjacencyMatrix = evaluateGraphInput("0 1 0\n1 0 1\n0 1 0", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  adjacencyMatrix.formatKind === "adjacency-matrix",
  "square numeric input should prefer adjacency-matrix parsing before edge-list parsing",
);

const adjacencyList = evaluateGraphInput("0: 1 2\n1: 2", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  adjacencyList.formatKind === "adjacency-list",
  "colon-separated input should prefer adjacency-list parsing before edge-list parsing",
);

const looseEdgeList = evaluateGraphInput("0 1\n1 2\n2 3", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  looseEdgeList.formatKind === "edge-pairs",
  "plain pairs without an N M header should fall back to loose edge-list parsing",
);

const constrainedModel: GraphModel = {
  ...createEmptyGraphModel({ directed: true, allowMultiEdges: false }),
  nodes: horizontalPair(100),
  edges: [{ id: "ab", source: "a", target: "b" }],
};

{
  const batch = [
    { id: "missing", source: "a", target: "missing" },
    { id: "ab2", source: "a", target: "b" },
    { id: "ba", source: "b", target: "a" },
    { id: "ba2", source: "b", target: "a" },
    { id: "aa", source: "a", target: "a" },
  ];
  const accepted = (directed: boolean) =>
    filterAddableEdges(
      {
        ...constrainedModel,
        settings: {
          ...constrainedModel.settings,
          directed,
          allowSelfLoops: false,
        },
      },
      batch,
    );
  expect(
    accepted(true)
      .map((edge) => edge.id)
      .join() === "ba" && accepted(false).length === 0,
    "batch additions check existing and earlier pairs in the requested direction",
  );
}

expect(
  reduceGraphIntent(
    constrainedModel,
    addEdgeCommand({ id: "duplicate", source: "a", target: "b" }),
  ).edges.length === 1,
  "reducer should reject duplicate add-edge when multi-edges are disabled",
);

const preparedNodeUpdate = prepareGraphTransaction(
  constrainedModel,
  updateNodeCommand("a", { label: "Updated" }),
  4,
);
expect(
  preparedNodeUpdate?.after.nodes[0]?.label === "Updated" &&
    preparedNodeUpdate.transaction.beforeRevision === 4 &&
    preparedNodeUpdate.transaction.afterRevision === 5,
  "prepared transactions should retain the completed after model and revision patch",
);
if (preparedNodeUpdate) {
  expect(
    JSON.stringify(
      prepareGraphPatch(
        preparedNodeUpdate.after,
        preparedNodeUpdate.transaction.backward,
      ).after,
    ) === JSON.stringify(constrainedModel),
    "node-only history restores the complete graph including untouched edges",
  );
}
const replacementModel: GraphModel = {
  ...constrainedModel,
  nodes: [
    { ...constrainedModel.nodes[1]!, label: "Changed" },
    { id: "c", label: "C", order: 2, x: 200, y: 0 },
  ],
  edges: [{ id: "bc", source: "b", target: "c", weight: "2" }],
};
expect(
  JSON.stringify(
    prepareGraphPatch(
      constrainedModel,
      diffGraphModels(constrainedModel, replacementModel),
    ).after,
  ) === JSON.stringify(replacementModel) &&
    JSON.stringify(
      prepareGraphPatch(
        replacementModel,
        diffGraphModels(replacementModel, constrainedModel),
      ).after,
    ) === JSON.stringify(constrainedModel),
  "replacement history preserves inserted, removed, edited and ordered elements in both directions",
);

const reversedConflictModel: GraphModel = {
  ...constrainedModel,
  edges: [
    { id: "ab", source: "a", target: "b" },
    { id: "ba", source: "b", target: "a" },
  ],
};

expect(
  reduceGraphIntent(
    reversedConflictModel,
    reverseEdgesCommand(["ab"]),
  ).edges.find((edge) => edge.id === "ab")?.source === "a",
  "reducer should leave a reversed edge unchanged when it would collide",
);
const bothReversed = reduceGraphIntent(
  reversedConflictModel,
  reverseEdgesCommand(["ba", "ab"]),
);
expect(
  bothReversed.edges
    .map(({ id, source, target }) => id + source + target)
    .join() === "abba,baab",
  "opposite edges can swap endpoints in one batch without changing edge order",
);

const weightedModel = {
  ...createEmptyGraphModel({ weighted: true, weightKind: "number" }),
  nodes: horizontalPair(100),
  edges: [{ id: "ab", source: "a", target: "b", weight: "2" }],
};

for (const [input, expected] of [
  ["INF", "INF"],
  ["容量 ∞", "容量 ∞"],
  [" 12 ", "12"],
  ["", "1"],
]) {
  const result = resolveInlineEditCommit(
    {
      kind: "edge-weight",
      edgeId: "ab",
      value: input,
      fallbackPosition: { x: 0, y: 0 },
    },
    weightedModel,
  );
  const updated =
    result.kind === "close" && result.command
      ? applyInlineEditIntent(weightedModel, result.command)
      : weightedModel;
  expect(
    updated.edges[0]?.weight === expected,
    "inline weight should trim text and default empty to 1",
  );
}

const invalidInlineWeight = resolveInlineEditCommit(
  {
    kind: "edge-weight",
    edgeId: "ab",
    value: "not-a-number",
    fallbackPosition: { x: 0, y: 0 },
  },
  weightedModel,
);

expect(
  invalidInlineWeight.kind === "close" && !!invalidInlineWeight.command,
  "text inline edge weight should commit successfully",
);

const unchangedInlineWeight = resolveInlineEditCommit(
  {
    kind: "edge-weight",
    edgeId: "ab",
    value: "2",
    fallbackPosition: { x: 0, y: 0 },
  },
  weightedModel,
);

expect(
  unchangedInlineWeight.kind === "close" && !unchangedInlineWeight.command,
  "unchanged inline edge weight should close without creating a command",
);

const changedInlineLabel = resolveInlineEditCommit(
  {
    kind: "node-label",
    nodeId: "a",
    value: "Alpha",
    fallbackPosition: { x: 0, y: 0 },
  },
  weightedModel,
);
const changedModel =
  changedInlineLabel.kind === "close" && changedInlineLabel.command
    ? applyInlineEditIntent(weightedModel, changedInlineLabel.command)
    : weightedModel;

expect(
  changedModel.nodes.find((node) => node.id === "a")?.label === "Alpha",
  "changed inline node label should create a command that updates the node",
);

const freeTextInlineLabel = resolveInlineEditCommit(
  {
    kind: "node-label",
    nodeId: "a",
    value: "始点 α 🧭",
    fallbackPosition: { x: 0, y: 0 },
  },
  changedModel,
);
const freeTextLabelModel =
  freeTextInlineLabel.kind === "close" && freeTextInlineLabel.command
    ? applyInlineEditIntent(changedModel, freeTextInlineLabel.command)
    : changedModel;

expect(
  freeTextLabelModel.nodes.find((node) => node.id === "a")?.label ===
    "始点 α 🧭",
  "inline node labels should preserve arbitrary Unicode text",
);

const blankInlineLabel = resolveInlineEditCommit(
  {
    kind: "node-label",
    nodeId: "a",
    value: "   ",
    fallbackPosition: { x: 0, y: 0 },
  },
  freeTextLabelModel,
);
const blankLabelModel =
  blankInlineLabel.kind === "close" && blankInlineLabel.command
    ? applyInlineEditIntent(freeTextLabelModel, blankInlineLabel.command)
    : freeTextLabelModel;

expect(
  blankLabelModel.nodes.find((node) => node.id === "a")?.label === "",
  "blank inline node labels should create an unlabeled node",
);

const oneBasedModel = applyIntent(
  {
    ...createEmptyGraphModel({ indexBase: 0 }),
    nodes: horizontalPair(100, ["0", "Custom"]),
    edges: [{ id: "ab", source: "a", target: "b" }],
  },
  updateSettingsCommand({ indexBase: 1, weighted: true }),
);

expect(
  oneBasedModel.nodes[0]?.label === "1" &&
    oneBasedModel.nodes[1]?.label === "Custom",
  "index-base updates should only rewrite generated node labels",
);

const relabeledAddBase = {
  ...createEmptyGraphModel({ indexBase: 0 }),
  nodes: horizontalPair(100, ["0", "1"]),
};
const relabeledAddModel = reduceGraphIntent(
  reduceGraphIntent(relabeledAddBase, updateNodeCommand("b", { label: "2" })),
  addNodeCommand({ id: "c", x: 200, y: 0 }),
);

expect(
  relabeledAddModel.nodes.find((node) => node.id === "c")?.label === "1",
  "new node labels should reuse gaps created by manual relabeling",
);

expect(
  oneBasedModel.edges[0]?.weight === "1",
  "enabling weighted mode should default blank edge weights to one",
);

const deletedSelectionModel = applyIntent(
  threeNodePath(),
  deleteSelectionCommand({ nodeIds: ["b"], edgeIds: [] }),
);

expect(
  deletedSelectionModel.nodes.map((node) => node.id).join(",") === "a,c" &&
    deletedSelectionModel.edges.length === 0,
  "delete-selection should remove selected nodes and dangling incident edges",
);

const emptyModel = createEmptyGraphModel();

const largeRoutingModel: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: Array.from({ length: 1000 }, (_, index) => ({
    id: `node-${index}`,
    label: `${index}`,
    order: index,
    x: index * 10,
    y: 0,
  })),
  edges: Array.from({ length: 500 }, (_, index) => ({
    id: `edge-${index}`,
    source: `node-${index % 1000}`,
    target: `node-${(index + 1) % 1000}`,
  })),
};

expect(
  resolveRoutingMode(emptyModel, "quality") !== "quality",
  "edge routing should skip node avoidance when there is no routing work",
);
expect(
  resolveRoutingMode(weightedModel, "quality") === "quality",
  "edge routing should keep node avoidance for small graphs",
);
expect(
  resolveRoutingMode(largeRoutingModel, "quality") !== "quality",
  "edge routing should skip node avoidance beyond the work limit",
);

const multiEdgeModel: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: [
    ...horizontalPair(180),
    { id: "c", label: "C", order: 2, x: 90, y: 8 },
  ],
  edges: [
    { id: "ab-1", source: "a", target: "b" },
    { id: "ab-2", source: "a", target: "b" },
    { id: "ba-1", source: "b", target: "a" },
  ],
};
const multiEdgeRouting = computeEdgeRouting(multiEdgeModel);
const canonicalMultiEdgeBows = multiEdgeModel.edges.map((edge) =>
  canonicalBow(edge, multiEdgeRouting.get(edge.id)?.bowPx ?? 0),
);
const sortedMultiEdgeBows = [...canonicalMultiEdgeBows].sort((a, b) => a - b);

expect(
  sortedMultiEdgeBows.every((bowPx, index) => {
    const nextBowPx = sortedMultiEdgeBows[index + 1];

    return nextBowPx === undefined || nextBowPx - bowPx >= 30;
  }),
  "multi-edge routing should keep parallel edges visually separated",
);

for (const edgeCount of [12, 13, 14, 40]) {
  const manyParallelEdges: GraphModel = {
    ...createEmptyGraphModel(),
    nodes: horizontalPair(180),
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      id: `ab-${index}`,
      source: "a",
      target: "b",
    })),
  };
  const bows = manyParallelEdges.edges
    .map((edge) => computeEdgeRouting(manyParallelEdges).get(edge.id)?.bowPx)
    .filter((bowPx): bowPx is number => bowPx != null);
  const uniqueBows = new Set(bows);

  expect(
    uniqueBows.size === edgeCount,
    `${edgeCount} parallel edges should all receive unique bow values`,
  );
}

const weightedParallelEdges = evaluateGraphInput("2 2\n0 1 10\n0 1 20", {
  indexBase: 0,
  weighted: true,
}).result.model;
const weightedParallelBows = weightedParallelEdges.edges.map(
  (edge) => computeEdgeRouting(weightedParallelEdges).get(edge.id)?.bowPx ?? 0,
);
expect(
  weightedParallelBows[0] === -weightedParallelBows[1] &&
    Math.abs(weightedParallelBows[0]) <= 36,
  "weighted parallel edges should stay near-symmetric instead of avoiding their own labels",
);

const mixedDirectedWeightedParallelEdges: GraphModel = {
  ...createEmptyGraphModel({ directed: true, weighted: true }),
  nodes: [
    ...horizontalPair(180),
    { id: "near", label: "near", order: 2, x: 90, y: 8 },
  ],
  edges: [
    { id: "ab-heavy", source: "a", target: "b", weight: "100000" },
    { id: "ba-heavy", source: "b", target: "a", weight: "200000" },
    { id: "ab-light", source: "a", target: "b", weight: "1" },
  ],
};
const mixedDirectedWeightedRouting = computeEdgeRouting(
  mixedDirectedWeightedParallelEdges,
);
const mixedDirectedWeightedCanonicalBows =
  mixedDirectedWeightedParallelEdges.edges
    .map((edge) =>
      canonicalBow(edge, mixedDirectedWeightedRouting.get(edge.id)?.bowPx ?? 0),
    )
    .toSorted((a, b) => a - b);

expect(
  mixedDirectedWeightedCanonicalBows.every((bowPx, index) => {
    const nextBowPx = mixedDirectedWeightedCanonicalBows[index + 1];

    return nextBowPx === undefined || nextBowPx - bowPx >= 30;
  }),
  "mixed-direction weighted parallel edges should still receive separated canonical routes",
);

const loopRoutingModel: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: [
    { id: "a", label: "A", order: 0, x: 0, y: 0 },
    { id: "near-default-loop", label: "B", order: 1, x: -30, y: -30 },
  ],
  edges: [{ id: "aa", source: "a", target: "a" }],
};
const loopRouting = computeEdgeRouting(loopRoutingModel);

expect(
  loopRouting.get("aa")?.loopDirectionDeg !== -45,
  "self-loop routing should choose another loop direction when the default side is occupied",
);

const weightedCrossingLabelGraph = evaluateGraphInput(
  "4 6\n0 1 1\n0 2 100\n0 3 1\n1 2 1\n1 3 1\n2 3 1",
  { indexBase: 0, weighted: true },
).result.model;

expect(
  (computeEdgeRouting(weightedCrossingLabelGraph).get("e1")?.bowPx ?? 0) !== 0,
  "weighted crossing edges should route the long weight label away from the shared center",
);

const adaptiveCurveGraph: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: [
    ...horizontalPair(320),
    { id: "near-1", label: "C", order: 2, x: 100, y: 0 },
    { id: "near-2", label: "D", order: 3, x: 220, y: 0 },
  ],
  edges: [{ id: "ab", source: "a", target: "b" }],
};
const adaptiveCurve = computeEdgeRouting(adaptiveCurveGraph).get("ab");
const simpleAdaptiveCurve = computeEdgeRouting(adaptiveCurveGraph, {
  mode: "simple",
}).get("ab");

expect(
  adaptiveCurve?.controlPointWeights.length === 1 &&
    Math.abs(adaptiveCurve.controlPointDistancesPx[0]) <= 180,
  "obstacle avoidance should stay a single bounded bend, the same shape a manual drag produces",
);
expect(
  simpleAdaptiveCurve?.controlPointWeights.length === 1 &&
    simpleAdaptiveCurve.controlPointDistancesPx[0] === 0,
  "simple routing should skip obstacle scoring and keep a straight edge",
);
expect(
  adaptiveCurve != null &&
    adaptiveCurveGraph.nodes
      .slice(2)
      .every(
        (node) =>
          createCurveNodeDistance(
            adaptiveCurveGraph.nodes[0]!,
            adaptiveCurveGraph.nodes[1]!,
            adaptiveCurve,
          )(node) >= 39,
      ),
  "adaptive routes should preserve node clearance without one oversized global bow",
);

const manualCurveGraph: GraphModel = {
  ...adaptiveCurveGraph,
  nodes: adaptiveCurveGraph.nodes.slice(0, 2),
  edges: [
    {
      id: "ab",
      source: "a",
      target: "b",
      routing: { bowPx: 24 },
    },
  ],
};
const manualCurve = computeEdgeRouting(manualCurveGraph).get("ab");

expect(
  manualCurve?.controlPointDistancesPx.length === 1 &&
    manualCurve.controlPointDistancesPx[0] === 24 &&
    manualCurve.controlPointWeights[0] === 0.5,
  "legacy manual bow overrides should remain a single control point",
);

const forwardCurve = {
  controlPointDistancesPx: [48, 64],
  controlPointWeights: [0.3, 0.72],
};
const reversedCurve = reverseEdgeCurve(forwardCurve);
const forwardSamples = sampleEdgeCurve(
  { x: 0, y: 0 },
  { x: 200, y: 40 },
  forwardCurve,
);
const reverseSamples = sampleEdgeCurve(
  { x: 200, y: 40 },
  { x: 0, y: 0 },
  reversedCurve,
).reverse();

expect(
  forwardSamples.every((point, index) => {
    const reversedPoint = reverseSamples[index];

    return (
      reversedPoint != null &&
      Math.hypot(point.x - reversedPoint.x, point.y - reversedPoint.y) < 0.001
    );
  }),
  "reversing a multi-control-point route should preserve its physical curve",
);

const incrementalGraph: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: [
    ...horizontalPair(200),
    { id: "c", label: "C", order: 2, x: 0, y: 160 },
    { id: "d", label: "D", order: 3, x: 200, y: 160 },
  ],
  edges: [
    { id: "ab", source: "a", target: "b" },
    { id: "cd", source: "c", target: "d" },
  ],
};
const previousIncrementalRoutes = computeEdgeRouting(incrementalGraph);
const incrementalRoutes = computeEdgeRouting(incrementalGraph, {
  previousMeta: previousIncrementalRoutes,
  mode: "quality",
  rerouteEdgeIds: new Set(["ab"]),
});

expect(
  incrementalRoutes.get("cd") === previousIncrementalRoutes.get("cd"),
  "interactive routing should reuse clean edge-group geometry without recomputing it",
);

const oversizedRoutingGraph: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: horizontalPair(200),
  edges: Array.from({ length: 201 }, (_, index) => ({
    id: `edge-${index}`,
    source: "a",
    target: "b",
  })),
};

{
  const startedAt = performance.now();
  const routes = computeEdgeRouting(oversizedRoutingGraph, { mode: "quality" });
  const elapsedMs = performance.now() - startedAt;

  expect(
    routes.size === oversizedRoutingGraph.edges.length && elapsedMs < 500,
    `quality routing should stay bounded on oversized inputs (took ${elapsedMs.toFixed(0)} ms)`,
  );
  expect(
    resolveRoutingMode(oversizedRoutingGraph, "quality") === "quality",
    "the coarse mode gate should only reject far larger graphs",
  );
}

finish();

function applyInlineEditIntent(
  model: GraphModel,
  intent: NonNullable<
    Extract<typeof changedInlineLabel, { kind: "close" }>["command"]
  >,
) {
  return applyIntent(model, intent);
}

function applyIntent(
  model: GraphModel,
  intent: Parameters<typeof prepareGraphTransaction>[1],
) {
  const prepared = prepareGraphTransaction(model, intent, 0);
  return prepared?.after ?? model;
}

function canonicalBow(edge: GraphEdge, bowPx: number) {
  return edge.source <= edge.target ? bowPx : -bowPx;
}

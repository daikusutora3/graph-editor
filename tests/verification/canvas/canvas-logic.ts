import { nudgeEdgeBend } from "@/features/graph-editor/core/layout/edge-route-geometry";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { resolveEdgeCreation } from "@/features/graph-editor/canvas/graph-canvas-edge-creation";
import { isEdgeCandidateBlocked } from "@/features/graph-editor/canvas/graph-canvas-edge-draft";
import { rangeSelectionFilterFromModifiers } from "@/features/graph-editor/canvas/range-selection-filter";
import {
  describeSelection,
  resolveSelectionActions,
} from "@/features/graph-editor/canvas/selection-actions";
import { selectionForTarget } from "@/features/graph-editor/shell/state/editor-selection";
import { selectionPalette } from "@/features/graph-editor/canvas/selection-color-actions";
import { detectBrowserLocale } from "@/lib/locale";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { createVerification } from "../assertions";
import { threeNodePath } from "../../fixtures/editor-graph";

const { expect, finish } = createVerification("Canvas logic");

const graph = threeNodePath({ allowSelfLoops: false, allowMultiEdges: false });
graph.edges[1]!.routing = { bowPx: 40, bowT: 0.5 };
const messages = messagesByLocale.en;
const mixedSelection = { nodeIds: ["a", "b"], edgeIds: ["ab"] };
{
  const colored = threeNodePath();
  colored.nodes[0]!.color = "blue";
  colored.edges[0]!.color = "blue";
  const palette = (nodes: string[], edges: string[]) =>
    selectionPalette(colored, new Set(nodes), new Set(edges));
  const mixed = palette(["a"], ["ab"]);
  const edges = palette([], ["bc"]);
  expect(
    mixed.mixedSelection &&
      mixed.swatchKind === "node" &&
      mixed.activeColor === "blue" &&
      palette(["a", "b"], ["ab"]).activeColor === null &&
      palette(["a"], ["ab", "bc"]).activeColor === null &&
      !edges.mixedSelection &&
      edges.swatchKind === "edge" &&
      edges.activeColor === "paper",
    "selection swatches use the common color across nodes and edges, including default colors",
  );
}
expect(
  selectionForTarget(
    { kind: "node", nodeId: "a" },
    mixedSelection,
    "context",
  ) === mixedSelection &&
    selectionForTarget(
      { kind: "edge", edgeId: "ab" },
      mixedSelection,
      "context",
    ) === mixedSelection &&
    JSON.stringify(
      selectionForTarget(
        { kind: "node", nodeId: "c" },
        mixedSelection,
        "context",
      ),
    ) === JSON.stringify({ nodeIds: ["c"], edgeIds: [] }) &&
    JSON.stringify(
      selectionForTarget(
        { kind: "edge", edgeId: "bc" },
        mixedSelection,
        "context",
      ),
    ) === JSON.stringify({ nodeIds: [], edgeIds: ["bc"] }),
  "context targets preserve an existing selection or replace it with the target",
);

const rangeModifiers = (shiftKey: boolean, altKey: boolean) => ({
  altKey,
  ctrlKey: true,
  metaKey: false,
  shiftKey,
});
expect(
  rangeSelectionFilterFromModifiers(rangeModifiers(false, false)) === "all" &&
    rangeSelectionFilterFromModifiers(rangeModifiers(true, false)) ===
      "nodes" &&
    rangeSelectionFilterFromModifiers(rangeModifiers(false, true)) === "edges",
  "range selection modifiers should distinguish all, nodes, and edges",
);
for (const filter of ["all", "nodes", "edges"] as const) {
  for (const modifier of ["ctrlKey", "metaKey", "shiftKey"] as const) {
    const event = {
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      [modifier]: true,
    };
    expect(
      rangeSelectionFilterFromModifiers(event, filter) === filter,
      `${modifier} range drag should use the chosen ${filter} target`,
    );
  }
  for (const modifier of ["ctrlKey", "metaKey"] as const) {
    const event = {
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      [modifier]: true,
    };
    expect(
      rangeSelectionFilterFromModifiers(event, filter) === "nodes" &&
        rangeSelectionFilterFromModifiers(
          { ...event, shiftKey: false, altKey: true },
          filter,
        ) === "edges",
      `${modifier} shortcuts should temporarily override the ${filter} target`,
    );
  }
}

const pickSource = resolveEdgeCreation({
  model: graph,
  draft: null,
  targetNodeId: "a",
});
expect(
  pickSource.kind === "update-draft" && pickSource.nextDraft === "a",
  "first tap in edge mode should pick the source",
);

const selfLoop = resolveEdgeCreation({
  model: graph,
  draft: "a",
  targetNodeId: "a",
});
expect(
  selfLoop.kind === "update-draft" && selfLoop.nextDraft === "a",
  "self loops should be rejected unless allowed",
);

const duplicate = resolveEdgeCreation({
  model: graph,
  draft: "a",
  targetNodeId: "b",
});
expect(
  duplicate.kind === "update-draft" && duplicate.nextDraft === "a",
  "duplicate edges should be rejected unless allowed",
);

const created = resolveEdgeCreation({
  model: graph,
  draft: "a",
  targetNodeId: "c",
});
expect(
  created.kind === "create-edge" &&
    created.source === "a" &&
    created.target === "c" &&
    created.nextDraft === null,
  "a valid target should create the edge and clear the source",
);

const chained = resolveEdgeCreation({
  model: graph,
  draft: "a",
  targetNodeId: "c",
  continueFromTarget: true,
});
expect(
  chained.kind === "create-edge" && chained.nextDraft === "c",
  "continueFromTarget should keep drawing from the new node",
);

const missing = resolveEdgeCreation({
  model: graph,
  draft: "a",
  targetNodeId: "zzz",
});
expect(
  missing.kind === "update-draft" && missing.nextDraft === "a",
  "an unknown target should be reported as missing",
);

expect(
  isEdgeCandidateBlocked(graph, "a", "a") &&
    isEdgeCandidateBlocked(graph, "a", "b") &&
    !isEdgeCandidateBlocked(graph, "a", "c"),
  "hover candidate errors should mirror the creation rules",
);

const edgeActions = resolveSelectionActions(
  graph,
  { nodeIds: [], edgeIds: ["bc"] },
  messages,
);
const ids = edgeActions.map((action) => action.id);
expect(
  ids.includes("edit") &&
    ids.includes("bend-left") &&
    ids.includes("bend-right") &&
    ids.includes("reset-curve") &&
    ids.includes("delete"),
  `a manually bent edge should offer edit, bend, reset and delete (got ${ids.join(",")})`,
);
expect(
  edgeActions
    .filter((action) => action.id.startsWith("bend-"))
    .every((action) => action.menuOnly === true),
  "bend actions should be menu-only",
);
expect(
  !resolveSelectionActions(graph, { nodeIds: [], edgeIds: ["ab"] }, messages)
    .map((action) => action.id)
    .includes("reset-curve"),
  "a straight edge should not offer reset-curve",
);
expect(
  resolveSelectionActions(graph, { nodeIds: ["a"], edgeIds: [] }, messages)
    .map((action) => action.id)
    .join(",") === "edit,delete",
  "a single node should offer edit and delete only",
);
const directedGraph: GraphModel = {
  ...graph,
  settings: { ...graph.settings, directed: true },
  edges: [...graph.edges, { id: "loop", source: "a", target: "a" }],
};
expect(
  resolveSelectionActions(
    directedGraph,
    { nodeIds: ["a"], edgeIds: ["missing", "bc", "loop", "bc"] },
    messages,
  )
    .map((action) => action.id)
    .join(",") === "reverse,delete",
  "mixed selections should offer reversal for an existing non-loop edge even with stale and duplicate ids",
);
expect(
  resolveSelectionActions(
    directedGraph,
    { nodeIds: [], edgeIds: ["missing", "loop", "loop"] },
    messages,
  )
    .map((action) => action.id)
    .join(",") === "delete",
  "stale and repeated loop ids should not offer reversal or single-edge actions",
);

expect(
  describeSelection(graph, { nodeIds: ["a"], edgeIds: [] }, messages) ===
    messages.chrome.selection.node("A") &&
    describeSelection(graph, { nodeIds: [], edgeIds: ["ab"] }, messages) ===
      messages.chrome.selection.edge("A", "B") &&
    describeSelection(
      graph,
      { nodeIds: ["a", "b"], edgeIds: ["ab"] },
      messages,
    ) === messages.chrome.selection.mixed(2, 1) &&
    describeSelection(
      { ...graph, nodes: graph.nodes.map((node) => ({ ...node, label: "" })) },
      { nodeIds: ["a"], edgeIds: [] },
      messages,
    ) === messages.canvas.unlabeledNode,
  "selection descriptions should name nodes and edges, labeled or not",
);

expect(
  detectBrowserLocale(["fr-FR", "zh-CN", "en"]) === "zh-Hans" &&
    detectBrowserLocale(["en-GB"]) === "en" &&
    detectBrowserLocale(["ja-JP"]) === "ja" &&
    detectBrowserLocale(undefined) === "ja",
  "browser locale detection should map regional tags and fall back to Japanese",
);

const autoBend = { controlPointDistancesPx: [128], controlPointWeights: [0.3] };
const nudge = nudgeEdgeBend(undefined, autoBend, 48);
expect(
  nudge?.bowPx === 176 && nudge.bowT === 0.3,
  "menu bend inherits displayed distance and position",
);
expect(
  nudgeEdgeBend(undefined, undefined, 48) === null,
  "no route means no speculative bend",
);
const manualNudge = nudgeEdgeBend({ bowPx: -128, bowT: 0.7 }, autoBend, -48);
expect(
  manualNudge?.bowPx === -176 && manualNudge.bowT === 0.7,
  "manual and reversed direction keep their own starting curve",
);
finish();

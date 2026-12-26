import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import cytoscape from "cytoscape";
import type {
  CollectionReturnValue,
  Core,
  EventObject,
  Position,
} from "cytoscape";
import { createStore } from "jotai/vanilla";

import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import { afterCytoscapeRender } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-render-request";
import { startVisibleTimeout } from "@/features/graph-editor/adapters/browser/visible-timeout";
import {
  edgeLabelHitArea,
  readNodeHitboxes,
  readEdgeLabelHitboxes,
  readRenderedEdgeLabelPosition,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { keepThinLinesWhole } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-thin-lines";
import { createEdgeLabelHitboxSnapshot } from "@/features/graph-editor/adapters/cytoscape/hitbox-reconciliation";
import { applyCytoscapeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import {
  defaultEdgeRoutingMeta,
  type EdgeRoutingMeta,
} from "@/features/graph-editor/core/layout/edge-routing";
import { createEdgeHitboxPath } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  parseGraphModelJson,
  serializeGraphModel,
} from "@/features/graph-editor/core/graph/graph-json";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import { executeCommandAtom } from "@/features/graph-editor/shell/state/history-atoms";
import { createVerification } from "../assertions";

import { createRenderedHitboxReader } from "@/features/graph-editor/adapters/cytoscape/rendered-hitbox-reader";

const { expect, finish } = createVerification("Canvas rendering");

verifyIncrementalHitboxes();
verifyImmutableModelHitboxes();
verifyCoincidentEdgeHitboxes();
verifyHitboxInvalidationDeduplication();
verifyRepeatedHitboxGeometry();
verifyEqualGeometryAfterPan();
verifyCachedRouteBounds();
verifyAffectedGeometry();
verifyParallelGeometryExpansion();
verifyBulkElementRemoval();
verifyLabelDimensions();
verifySizedLoopGeometry();
verifyThinLines();
verifyVisibleDeadline();
verifyRenderRequestCancellation();
finish();

/** Draws with the installed canvas renderer, whose methods the app wraps. */
function verifyThinLines() {
  const { cy, renderer } = createCalculationCanvas(fixture());
  const Canvas = cytoscape("renderer", "canvas") as { prototype: object };
  Object.setPrototypeOf(renderer, Canvas.prototype);
  cy.nodes().style("border-width", 2);
  keepThinLinesWhole(cy);

  const strokedPixels = (method: "drawNode" | "drawEdge", scale: number) => {
    const strokes: number[] = [];
    const noop = () => {};
    const context = {
      lineWidth: 0,
      getTransform: () => ({ a: scale }),
      setLineDash: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      ellipse: noop,
      translate: noop,
      fill: noop,
      stroke() {
        strokes.push(this.lineWidth * scale);
      },
    };
    const element = method === "drawNode" ? cy.nodes() : cy.edges();
    const draw = (
      renderer as unknown as Record<string, (...input: unknown[]) => void>
    )[method]!;
    draw.call(renderer, context, element.first(), undefined, false);
    return strokes.map((pixels) => Number(pixels.toFixed(6)));
  };
  const edgeWidth = cy.edges().first().numericStyle("width");

  expect(
    JSON.stringify(strokedPixels("drawEdge", 2)) ===
      JSON.stringify([edgeWidth * 2]) &&
      JSON.stringify(strokedPixels("drawNode", 2)) === "[4]",
    "lines that are wide enough keep their own width",
  );
  expect(
    JSON.stringify(strokedPixels("drawEdge", 0.1)) === "[1]" &&
      JSON.stringify(strokedPixels("drawNode", 0.1)) === "[1]",
    "edges and vertex outlines are still a whole pixel wide when zoomed out",
  );
  cy.destroy();
}

function verifyBulkElementRemoval() {
  const graph: GraphModel = {
    ...fixture(),
    settings: {
      ...fixture().settings,
      allowMultiEdges: true,
      allowSelfLoops: true,
    },
    edges: [
      ...Array.from({ length: 200 }, (_, index) => ({
        id: `parallel${index}`,
        source: index % 2 ? "a" : "b",
        target: index % 2 ? "b" : "a",
        label: String(index),
      })),
      { id: "loop1", source: "a", target: "a", label: "first loop" },
      { id: "loop2", source: "a", target: "a", label: "second loop" },
      { id: "ac", source: "a", target: "c", label: "removed with node" },
      { id: "de", source: "d", target: "e", label: "remote" },
    ],
  };
  const nextGraph = {
    ...graph,
    nodes: graph.nodes.filter((node) => node.id !== "c"),
    edges: graph.edges.filter((edge) =>
      ["parallel199", "loop2", "de"].includes(edge.id),
    ),
  };
  const current = createCalculationCanvas(graph).cy;
  const reference = createCalculationCanvas(nextGraph).cy;
  const prototype = Object.getPrototypeOf(current.collection()) as {
    parallelEdges: CollectionReturnValue["parallelEdges"];
    remove: CollectionReturnValue["remove"];
  };
  const originalParallelEdges = prototype.parallelEdges;
  const originalRemove = prototype.remove;
  let removing = false;
  const expansions: number[] = [];
  const removals: number[] = [];
  try {
    const sibling = current.getElementById("parallel199");
    sibling.select().addClass("range-preview");
    prototype.parallelEdges = function (this: CollectionReturnValue) {
      if (!removing) expansions.push(this.length);
      return originalParallelEdges.call(this);
    };
    prototype.remove = function (this: CollectionReturnValue) {
      removals.push(this.length);
      removing = true;
      try {
        return originalRemove.call(this);
      } finally {
        removing = false;
      }
    };
    const synced = syncCytoscapeElements(current, definitions(nextGraph));
    expect(
      synced.removed === 202 && removals.length === 202,
      "bulk model removal must count all missing nodes and edges",
    );
    expect(
      expansions.length === 1 && expansions[0] === 3,
      "bulk removal must expand reversed parallel edges, loops and incident edges once per endpoint pair",
    );
    expect(
      current.getElementById("parallel199") === sibling &&
        sibling.selected() &&
        sibling.hasClass("range-preview"),
      "bulk removal must preserve surviving element identity, selection and transient classes",
    );
    expect(
      refreshCytoscapeGeometry(synced.changedElements) === 2,
      "bulk removal must refresh the surviving parallel and loop groups only",
    );

    const sorted = <T extends { id: string }>(items: T[]) =>
      items.toSorted((a, b) => a.id.localeCompare(b.id));
    expect(
      JSON.stringify(sorted(readNodeHitboxes(current, nextGraph))) ===
        JSON.stringify(sorted(readNodeHitboxes(reference, nextGraph))) &&
        JSON.stringify(sorted(readEdgeLabelHitboxes(current, nextGraph))) ===
          JSON.stringify(sorted(readEdgeLabelHitboxes(reference, nextGraph))),
      "bulk removal must retain the exact geometry of a fresh final graph",
    );
    expect(
      current
        .elements()
        .map((element) => element.id())
        .join(",") === "a,b,de,d,e,loop2,parallel199",
      "bulk removal must preserve the established element and overlay focus order",
    );
    expansions.length = 0;
    const emptied = syncCytoscapeElements(current, []);
    expect(
      emptied.removed === 7 &&
        current.elements().empty() &&
        expansions.length === 0 &&
        emptied.changedElements.empty(),
      "resetting a graph must remove every remaining element without expanding obsolete edge geometry",
    );
    syncCytoscapeElements(current, definitions(nextGraph));
    expect(
      current.nodes().length === 4 && current.edges().length === 3,
      "a reset must allow the same IDs to be added without stale references",
    );
  } finally {
    prototype.parallelEdges = originalParallelEdges;
    prototype.remove = originalRemove;
    current.destroy();
    reference.destroy();
  }
}

function verifyParallelGeometryExpansion() {
  let graph: GraphModel = {
    ...fixture(),
    settings: {
      ...fixture().settings,
      allowMultiEdges: true,
      allowSelfLoops: true,
    },
    edges: [
      ...Array.from({ length: 200 }, (_, index) => ({
        id: `parallel${index}`,
        source: index % 2 ? "a" : "b",
        target: index % 2 ? "b" : "a",
        label: String(index),
      })),
      { id: "loop1", source: "a", target: "a", label: "first loop" },
      { id: "loop2", source: "a", target: "a", label: "second loop" },
      { id: "de", source: "d", target: "e", label: "remote" },
    ],
  };
  const current = createCalculationCanvas(graph).cy;
  const reference = createCalculationCanvas(graph).cy;
  const prototype = Object.getPrototypeOf(current.collection()) as {
    parallelEdges: CollectionReturnValue["parallelEdges"];
  };
  const original = prototype.parallelEdges;
  let expanded: number[] = [];
  const refresh = (changed: CollectionReturnValue) => {
    prototype.parallelEdges = function (this: CollectionReturnValue) {
      expanded.push(this.length);
      return original.call(this);
    };
    try {
      expanded = [];
      return refreshCytoscapeGeometry(changed);
    } finally {
      prototype.parallelEdges = original;
    }
  };
  const refreshReference = (changed: CollectionReturnValue) => {
    const affected = changed
      .cy()
      .collection(changed)
      .filter((element) => !element.removed());
    affected.merge(affected.nodes().connectedEdges());
    affected.merge(affected.edges().parallelEdges());
    const geometry = affected as unknown as {
      updateStyle(): void;
      boundingBox(options: { useCache: false }): void;
    };
    geometry.updateStyle();
    geometry.boundingBox({ useCache: false });
  };
  const compare = (message: string) => {
    expect(
      JSON.stringify(readNodeHitboxes(current, graph)) ===
        JSON.stringify(readNodeHitboxes(reference, graph)) &&
        JSON.stringify(readEdgeLabelHitboxes(current, graph)) ===
          JSON.stringify(readEdgeLabelHitboxes(reference, graph)),
      `${message}: representative expansion retains exact reference shapes and order`,
    );
  };
  try {
    for (let pass = 0; pass < 4; pass++) {
      for (const cy of [current, reference])
        cy.getElementById("a").position({ x: pass * 7, y: pass * -11 });
      expect(
        refresh(current.getElementById("a")) === 203 && expanded[0] === 2,
        "moving a node expands one reversed-edge group and one loop group, regardless of sibling count",
      );
      refreshReference(reference.getElementById("a"));
      compare(`move ${pass}`);
    }
    for (const cy of [current, reference])
      cy.getElementById("parallel0").data({
        controlPointDistances: [96],
        bow: 96,
      });
    expect(
      refresh(current.getElementById("parallel0")) === 200 && expanded[0] === 1,
      "a single reversed-edge change still refreshes every sibling exactly once",
    );
    refreshReference(reference.getElementById("parallel0"));
    compare("reversed route change");

    graph = {
      ...graph,
      edges: graph.edges.filter((edge) => edge.id !== "loop1"),
    };
    refresh(syncCytoscapeElements(current, definitions(graph)).changedElements);
    refreshReference(
      syncCytoscapeElements(reference, definitions(graph)).changedElements,
    );
    compare("self-loop removal");
    graph = {
      ...graph,
      edges: [
        ...graph.edges,
        { id: "loop3", source: "a", target: "a", label: "new loop" },
      ],
    };
    expect(
      refresh(
        syncCytoscapeElements(current, definitions(graph)).changedElements,
      ) === 2 && expanded[0] === 1,
      "adding a self-loop expands only its current loop group",
    );
    refreshReference(
      syncCytoscapeElements(reference, definitions(graph)).changedElements,
    );
    compare("self-loop addition");
    graph = {
      ...graph,
      edges: graph.edges.filter((edge) => edge.id !== "parallel0"),
    };
    refresh(syncCytoscapeElements(current, definitions(graph)).changedElements);
    refreshReference(
      syncCytoscapeElements(reference, definitions(graph)).changedElements,
    );
    compare("parallel removal");
    expect(
      refresh(current.collection()) === 0,
      "empty geometry changes do not expand any group",
    );
  } finally {
    prototype.parallelEdges = original;
    current.destroy();
    reference.destroy();
  }
}

function fixture(): GraphModel {
  return {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 300, y: 0 },
      { id: "c", label: "C", order: 2, x: 150, y: 250 },
      { id: "d", label: "D", order: 3, x: 700, y: 0 },
      { id: "e", label: "E", order: 4, x: 1000, y: 0 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b", label: "1" },
      { id: "ac", source: "a", target: "c", label: "abcdefghij" },
      { id: "de", source: "d", target: "e", label: "1" },
    ],
  };
}

function definitions(
  graph: GraphModel,
  edgeRoutingMeta?: ReadonlyMap<string, EdgeRoutingMeta>,
) {
  return graphModelToCytoscapeElements(graph, {
    edgeRoutingMeta:
      edgeRoutingMeta ??
      new Map(graph.edges.map((edge) => [edge.id, defaultEdgeRoutingMeta])),
  });
}

function verifyIncrementalHitboxes() {
  let graph = fixture();
  const { cy } = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(cy);
  const check = (message: string) => {
    const snapshot = reader.read(graph, true);
    expect(
      JSON.stringify(snapshot.nodes) ===
        JSON.stringify(readNodeHitboxes(cy, graph)),
      `${message}: node geometry equals a full read`,
    );
    expect(
      JSON.stringify(snapshot.edges) ===
        JSON.stringify(readEdgeLabelHitboxes(cy, graph)),
      `${message}: edge geometry equals a full read`,
    );
    return snapshot;
  };
  try {
    const initial = check("initial");
    const unchanged = reader.read(graph, true);
    expect(
      initial.nodes === unchanged.nodes && initial.edges === unchanged.edges,
      "idle frames reuse the geometry snapshot",
    );

    cy.getElementById("a").data("interactionTest", 1);
    cy.getElementById("ab").data("interactionTest", 1);
    const unchangedInvalidation = check("unrelated data invalidation");
    expect(
      initial.nodes === unchangedInvalidation.nodes &&
        initial.edges === unchangedInvalidation.edges,
      "invalidations without geometry changes preserve both arrays",
    );
    const initialJson = JSON.stringify(initial);
    cy.getElementById("a").unlock().position({ x: 60, y: 40 });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("a")));
    const moved = check("node movement");
    expect(
      initial.nodes[3] === moved.nodes[3] &&
        initial.edges![2] === moved.edges![2],
      "moving one node retains remote entries",
    );
    expect(
      JSON.stringify(initial) === initialJson &&
        moved.nodes !== initial.nodes &&
        moved.edges !== initial.edges,
      "local updates publish new arrays without mutating previous snapshots",
    );
    const sameModel = check("unchanged geometry before model replacement");
    graph = { ...graph, nodes: [...graph.nodes], edges: [...graph.edges] };
    const replacedModel = check("equivalent graph model");
    expect(
      sameModel.nodes === replacedModel.nodes &&
        sameModel.edges === replacedModel.edges,
      "full reads of equivalent geometry preserve array identity",
    );
    cy.getElementById("de").data({ bow: 70, controlPointDistances: [70] });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("de")));
    check("remote routing change");
    cy.getElementById("a").style("width", 220);
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("a")));
    check("label/width style change");
    cy.zoom(1.5);
    cy.pan({ x: 100, y: 80 });
    check("zoom and pan");
    expect(
      reader.read(graph, false).edges === null,
      "drawing modes skip edge geometry",
    );
    cy.getElementById("d").unlock().position({ x: 720, y: 20 });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("d")));
    reader.read(graph, false);
    check("returning to selection reads hidden geometry");
    graph = {
      ...graph,
      edges: [
        ...graph.edges,
        { id: "ab2", source: "a", target: "b", label: "2" },
      ],
    };
    refreshCytoscapeGeometry(
      syncCytoscapeElements(cy, definitions(graph)).changedElements,
    );
    check("parallel addition");
    cy.getElementById("ab").data({ bow: -64, controlPointDistances: [-64] });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("ab")));
    check("parallel routing update");
    graph = {
      ...graph,
      edges: graph.edges.filter((edge) => edge.id !== "ab2"),
    };
    refreshCytoscapeGeometry(
      syncCytoscapeElements(cy, definitions(graph)).changedElements,
    );
    check("parallel removal");
    graph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "a" ? { ...node, label: "renamed" } : node,
      ),
    };
    syncCytoscapeElements(cy, definitions(graph));
    check("model label update");

    const detached = cy.getElementById("c").remove();
    cy.add(detached);
    refreshCytoscapeGeometry(cy.elements());
    const reordered = check("element reorder");
    const reorderedJson = JSON.stringify(reordered);
    cy.getElementById("c").unlock().position({ x: 200, y: 220 });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("c")));
    check("movement after reorder");
    expect(
      JSON.stringify(reordered) === reorderedJson,
      "reindexed updates preserve the earlier ordered snapshot",
    );
    graph = {
      ...graph,
      nodes: graph.nodes.filter((node) => node.id !== "b"),
      edges: graph.edges.filter((edge) => edge.target !== "b"),
    };
    refreshCytoscapeGeometry(
      syncCytoscapeElements(cy, definitions(graph)).changedElements,
    );
    check("node removal");
    cy.getElementById("e").unlock().position({ x: 900, y: 50 });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("e")));
    check("movement after removal");
    const beforeDormant = check("before dormant selection");
    reader.read(graph, false);
    const afterDormant = check("unchanged return to selection");
    expect(
      beforeDormant.nodes === afterDormant.nodes &&
        beforeDormant.edges === afterDormant.edges,
      "selection mode preserves unchanged dormant overlay arrays",
    );
  } finally {
    reader.dispose();
    cy.destroy();
  }
}

function verifyImmutableModelHitboxes() {
  const stored: GraphModel = {
    ...createEmptyGraphModel({ weighted: true }),
    nodes: Array.from({ length: 100 }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label: String(index),
      x: (index % 10) * 100,
      y: Math.floor(index / 10) * 100,
    })),
    edges: Array.from({ length: 300 }, (_, index) => ({
      id: `e${index}`,
      source: `n${Math.floor(index / 3)}`,
      target: `n${(Math.floor(index / 3) + (index % 3) + 1) % 100}`,
      weight: "1",
    })),
  };
  let graph = parseGraphModelJson(serializeGraphModel(stored))!;
  expect(
    graph !== null,
    "operation-count fixture passes the saved-model contract",
  );
  const store = createStore();
  expect(
    store.set(executeCommandAtom, {
      type: "replace-model",
      label: "Hitbox fixture",
      model: graph,
    }).status === "applied",
    "operation-count fixture enters through the normal graph transaction",
  );
  const { cy, renderer } = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(cy);
  const prototype = Object.getPrototypeOf(cy.collection()) as {
    renderedPosition(this: CollectionReturnValue): Position;
    renderedMidpoint(this: CollectionReturnValue): Position;
  };
  const originalPosition = prototype.renderedPosition;
  const originalMidpoint = prototype.renderedMidpoint;
  let positions = 0;
  let midpoints = 0;
  prototype.renderedPosition = function () {
    positions += this.length;
    return originalPosition.call(this);
  };
  prototype.renderedMidpoint = function () {
    midpoints += this.length;
    return originalMidpoint.call(this);
  };
  const countedRead = (includeEdges = true) => {
    positions = midpoints = 0;
    const snapshot = reader.read(graph, includeEdges);
    return { snapshot, positions, midpoints };
  };
  const check = (message: string) => {
    const measured = countedRead();
    expect(
      JSON.stringify(measured.snapshot) ===
        JSON.stringify({
          nodes: readNodeHitboxes(cy, graph),
          edges: readEdgeLabelHitboxes(cy, graph),
        }),
      `${message}: immutable updates equal full geometry, text and Cytoscape order`,
    );
    return measured;
  };
  try {
    const initial = check("initial").snapshot;
    const originalJson = JSON.stringify(initial);
    expect(
      store.set(executeCommandAtom, {
        type: "update-edge",
        edgeId: "e0",
        patch: { weight: "2" },
      }).status === "applied",
      "weight edit uses a real successful immutable command",
    );
    graph = store.get(graphAtom);
    expect(
      JSON.stringify(parseGraphModelJson(serializeGraphModel(graph))) ===
        JSON.stringify(graph),
      "edited operation-count fixture remains a canonical saved graph",
    );
    const synced = syncCytoscapeElements(cy, definitions(graph));
    renderer.flushRenderedStyleQueue();
    expect(
      synced.updated === 1 && cy.getElementById("e0").data("label") === "2",
      "adapter changes only the weighted label of the edited edge",
    );
    const edited = check("weighted edge edit");
    expect(
      edited.positions === 2 && edited.midpoints === 1,
      "one immutable edge edit reads two endpoints and one edge midpoint",
    );
    positions = midpoints = 0;
    readNodeHitboxes(cy, graph);
    readEdgeLabelHitboxes(cy, graph);
    expect(
      positions === 200 && midpoints === 300,
      "same-host full-read reference reads 200 positions and 300 midpoints",
    );
    expect(
      edited.snapshot.nodes === initial.nodes &&
        edited.snapshot.edges![1] === initial.edges![1] &&
        JSON.stringify(initial) === originalJson,
      "edge edits retain remote entries and do not mutate earlier snapshots",
    );
    const idle = countedRead();
    expect(
      idle.positions === 0 &&
        idle.midpoints === 0 &&
        idle.snapshot.edges === edited.snapshot.edges,
      "idle reads after an immutable edit reuse all geometry",
    );
    graph = parseGraphModelJson(serializeGraphModel(graph))!;
    const replaced = check("equivalent storage-model replacement");
    expect(
      replaced.positions === 0 &&
        replaced.midpoints === 0 &&
        replaced.snapshot.nodes === edited.snapshot.nodes &&
        replaced.snapshot.edges === edited.snapshot.edges,
      "equivalent model replacement reuses snapshots without geometry reads",
    );
    graph = {
      ...graph,
      nodes: [...graph.nodes].reverse(),
      edges: [...graph.edges].reverse(),
    };
    const reordered = check("model-only order change");
    expect(
      reordered.positions === 0 && reordered.midpoints === 0,
      "model-only reordering preserves the renderer's iteration order cheaply",
    );

    graph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "n0" ? { ...node, label: "renamed" } : node,
      ),
      edges: graph.edges.map((edge) =>
        edge.id === "e299" ? { ...edge, label: "explicit" } : edge,
      ),
    };
    const labels = check("model-only display-label change");
    expect(
      labels.snapshot.nodes.find((node) => node.id === "n0")?.label ===
        "renamed" &&
        labels.snapshot.edges!.find((edge) => edge.id === "e299")?.label ===
          "explicit" &&
        labels.positions < 200 &&
        labels.midpoints < 300,
      "changed model labels refresh local hitboxes without a data event",
    );
    refreshCytoscapeGeometry(
      syncCytoscapeElements(cy, definitions(graph)).changedElements,
    );
    check("adapter catches up with model-only metadata");
    graph = { ...graph, settings: { ...graph.settings, weighted: false } };
    syncCytoscapeElements(cy, definitions(graph));
    check("weighted-label settings change");
    cy.getElementById("n50").style({ width: 144, "font-size": 20 });
    cy.getElementById("e150").style({ "font-size": 22, color: "red" });
    refreshCytoscapeGeometry(
      cy.getElementById("n50").union(cy.getElementById("e150")),
    );
    check("font, color and node-size events");
    cy.zoom(0.75);
    cy.pan({ x: 12, y: -31 });
    check("camera changes after model replacement");
    expect(
      countedRead(false).snapshot.edges === null,
      "drawing mode omits edge hitboxes",
    );
    cy.getElementById("e0").data({ bow: 76, controlPointDistances: [76] });
    refreshCytoscapeGeometry(cy.getElementById("e0"));
    countedRead(false);
    check("return to selection after a hidden route edit");
  } finally {
    prototype.renderedPosition = originalPosition;
    prototype.renderedMidpoint = originalMidpoint;
    reader.dispose();
    cy.destroy();
  }
}

function verifyCoincidentEdgeHitboxes() {
  const graph: GraphModel = {
    ...createEmptyGraphModel({ allowSelfLoops: true }),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 0, y: 0 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b" },
      { id: "aa", source: "a", target: "a" },
    ],
  };
  const before = serializeGraphModel(graph);
  const { cy } = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(cy);
  try {
    const initial = reader.read(graph, true).edges!;
    const ordinary = initial.find((edge) => edge.id === "ab")!;
    const loop = initial.find((edge) => edge.id === "aa")!;
    expect(
      !cy.getElementById("ab").isLoop() &&
        !ordinary.isLoop &&
        createEdgeHitboxPath(ordinary) === "",
      "distinct coincident vertices have no loop-shaped transparent stroke target",
    );
    expect(
      cy.getElementById("aa").isLoop() &&
        loop.isLoop &&
        createEdgeHitboxPath(loop).includes("Q"),
      "a true self-loop retains the installed renderer's visible loop hitbox",
    );

    const fallback = (isLoop: boolean) =>
      readRenderedEdgeLabelPosition(
        {
          getElementById: () => ({
            empty: () => false,
            isEdge: () => true,
            isLoop: () => isLoop,
            source: () => ({ renderedPosition: () => ({ x: 10, y: 20 }) }),
            target: () => ({ renderedPosition: () => ({ x: 10, y: 20 }) }),
            renderedMidpoint: () => ({ x: NaN, y: NaN }),
          }),
        } as unknown as Core,
        "edge",
      );
    expect(
      JSON.stringify(fallback(false)) === JSON.stringify({ x: 10, y: 20 }) &&
        JSON.stringify(fallback(true)) === JSON.stringify({ x: 46, y: -16 }),
      "label fallback offsets only true endpoint-identity self-loops",
    );
    cy.getElementById("b").unlock().position({ x: 120, y: 90 });
    refreshCytoscapeGeometry(cy.getElementById("b"));
    const separated = reader.read(graph, true).edges!;
    expect(
      createEdgeHitboxPath(
        separated.find((edge) => edge.id === "ab")!,
      ).includes("Q") && separated.find((edge) => edge.id === "aa") === loop,
      "separating coincident vertices restores their ordinary curve and retains remote loop geometry",
    );
    expect(
      serializeGraphModel(graph) === before,
      "hitbox reads never rewrite coincident graph data",
    );
  } finally {
    reader.dispose();
    cy.destroy();
  }
}

function verifyHitboxInvalidationDeduplication() {
  let invalidate: ((event: EventObject) => void) | null = null;
  let fullReads = 0;
  let parallelExpansions = 0;
  let connectedExpansions = 0;
  let visitedEdges = 0;
  const core = {
    on: (_events: string, listener: (event: EventObject) => void) => {
      invalidate = listener;
    },
    off: () => {
      invalidate = null;
    },
    pan: () => ({ x: 0, y: 0 }),
    zoom: () => 1,
    nodes: () => {
      fullReads++;
      return [];
    },
    edges: () => [],
  } as unknown as Core;
  const edges: {
    id(): string;
    isNode(): boolean;
    parallelEdges(): {
      forEach(visit: (edge: { id(): string }) => void): void;
    };
  }[] = Array.from({ length: 1000 }, (_, index) => ({
    id: () => `e${index}`,
    isNode: () => false,
    parallelEdges: () => {
      parallelExpansions++;
      return {
        forEach: (visit: (edge: { id(): string }) => void) => {
          for (const edge of edges) {
            visitedEdges++;
            visit(edge);
          }
        },
      };
    },
  }));
  const node = {
    id: () => "a",
    isNode: () => true,
    connectedEdges: () => {
      connectedExpansions++;
      return edges;
    },
  };
  const emit = (type: string, target: unknown) =>
    invalidate!({ type, target } as EventObject);
  const graph = createEmptyGraphModel();
  const reader = createRenderedHitboxReader(core);
  try {
    for (const edge of edges) emit("style", edge);
    expect(
      parallelExpansions === 0 && visitedEdges === 0,
      "pending full reads skip every redundant parallel-edge expansion",
    );
    reader.read(graph, true);
    for (const edge of edges) emit("style", edge);
    expect(
      parallelExpansions === 1 && visitedEdges === edges.length,
      "one thousand sibling style events expand their parallel group only once",
    );
    emit("style", core);
    reader.read(graph, true);
    for (let repeat = 0; repeat < 10; repeat++) emit("position", node);
    for (const edge of edges) emit("style", edge);
    expect(
      connectedExpansions === 1 && parallelExpansions === 1,
      "repeated node events and subsequent incident-edge events reuse dirty membership",
    );

    for (const boundary of ["add", "remove", "core"]) {
      const previousReads = fullReads;
      emit(
        boundary === "core" ? "style" : boundary,
        boundary === "core" ? core : edges[0],
      );
      for (const edge of edges) emit("style", edge);
      reader.read(graph, true);
      expect(
        fullReads === previousReads + 1,
        `${boundary} invalidation takes precedence over existing dirty elements`,
      );
      emit("style", edges[0]);
    }
  } finally {
    reader.dispose();
  }
  expect(invalidate === null, "disposing a hitbox reader removes its listener");
}

function verifyRepeatedHitboxGeometry() {
  const graph = {
    ...fixture(),
    edges: [
      ...fixture().edges,
      { id: "ba", source: "b", target: "a", label: "reverse" },
      { id: "loop1", source: "a", target: "a", label: "first loop" },
      { id: "loop2", source: "a", target: "a", label: "second loop" },
    ],
  };
  const { cy } = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(cy);
  const check = (message: string) => {
    const snapshot = reader.read(graph, true);
    expect(
      JSON.stringify(snapshot.nodes) ===
        JSON.stringify(readNodeHitboxes(cy, graph)) &&
        JSON.stringify(snapshot.edges) ===
          JSON.stringify(readEdgeLabelHitboxes(cy, graph)),
      `${message}: deduplicated events preserve full-read geometry and order`,
    );
    return snapshot;
  };
  try {
    const before = check("initial reverse edges and self-loops");
    const node = cy.getElementById("a").unlock();
    node.position({ x: 20, y: 30 });
    node.position({ x: 40, y: 60 });
    node.style({ width: 220, shape: "round-rectangle" });
    cy.getElementById("ab").data({
      bow: 32,
      controlPointDistances: [32],
    });
    cy.getElementById("ab").data({
      bow: 64,
      controlPointDistances: [64],
    });
    cy.getElementById("ba").data({
      bow: -96,
      controlPointDistances: [-96],
    });
    cy.getElementById("loop1").data({
      loopDirection: "-45deg",
      loopStepSize: 90,
    });
    cy.getElementById("loop2").data({
      loopDirection: "45deg",
      loopStepSize: 130,
    });
    refreshCytoscapeGeometry(cy.collection(node));
    const changed = check("multiple moves, sizes, reverse routes and loops");
    expect(
      changed.nodes.find((entry) => entry.id === "a")?.x === 40 &&
        changed.nodes.find((entry) => entry.id === "a")?.y === 60 &&
        changed.edges!.find((entry) => entry.id === "de") ===
          before.edges!.find((entry) => entry.id === "de"),
      "a dirty element reads its latest geometry while remote entries retain identity",
    );
    node.position({ x: 50, y: 70 });
    const detached = cy.getElementById("loop1").remove();
    cy.add(detached);
    refreshCytoscapeGeometry(cy.collection(node));
    check("dirty node followed by loop removal and re-addition");
  } finally {
    reader.dispose();
    cy.destroy();
  }
}

function verifyEqualGeometryAfterPan() {
  const graph = {
    ...createEmptyGraphModel(),
    nodes: [{ id: "a", label: "A", order: 0, x: 0, y: 0 }],
  };
  const { cy } = createCalculationCanvas(graph);
  const reader = createRenderedHitboxReader(cy);
  try {
    const before = reader.read(graph, true);
    cy.pan({ x: 100, y: 0 });
    cy.getElementById("a").position({ x: -100, y: 0 });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("a")));
    const after = reader.read(graph, true);
    expect(
      before.nodes === after.nodes &&
        before.edges === after.edges &&
        cy.pan().x === 100,
      "pan and opposite node movement reuse equal geometry: viewport synchronization cannot depend on array changes alone",
    );
  } finally {
    reader.dispose();
    cy.destroy();
  }
}

function verifySizedLoopGeometry() {
  const graph = fixture();
  graph.nodes[0]!.label = "long-label-node-000000";
  graph.edges = [
    { id: "loop", source: "a", target: "a", label: "loop A" },
    { id: "loop2", source: "a", target: "a", label: "loop B" },
    {
      id: "manual",
      source: "b",
      target: "b",
      label: "manual",
      routing: { loopDirectionDeg: 225, loopSweepDeg: 65 },
    },
    graph.edges[2]!,
  ];
  const modelBefore = JSON.stringify(graph);
  const automatic = {
    ...defaultEdgeRoutingMeta,
    loopDirectionDeg: 45,
    loopSweepDeg: 65,
    loopStepSizePx: 110,
  };
  const manual = {
    ...defaultEdgeRoutingMeta,
    loopDirectionDeg: 225,
    loopSweepDeg: 65,
  };
  const routes = new Map<string, EdgeRoutingMeta>([
    ["loop", automatic],
    ["loop2", { ...automatic, loopDirectionDeg: 225 }],
    ["manual", manual],
    ["de", defaultEdgeRoutingMeta],
  ]);
  const { cy } = createCalculationCanvas(graph, routes);
  try {
    cy.getElementById("a").style({ width: 220, shape: "round-rectangle" });
    refreshCytoscapeGeometry(cy.collection(cy.getElementById("a")));
    cy.zoom(1.5);
    cy.pan({ x: 100, y: 80 });
    const hitboxes = readEdgeLabelHitboxes(cy, graph);
    for (const id of ["loop", "loop2", "manual"]) {
      const edge = cy.getElementById(id);
      const box = hitboxes.find((item) => item.id === id)!;
      const points = [
        edge.renderedSourceEndpoint(),
        edge.renderedControlPoints()[0]!,
        edge.renderedMidpoint(),
        edge.renderedControlPoints()[1]!,
        edge.renderedTargetEndpoint(),
      ];
      const path = createEdgeHitboxPath(box);
      const coordinates = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(
        path.match(/Q/g)?.length === 2 &&
          points.every(
            (point, index) =>
              Math.abs(coordinates[index * 2]! - point.x) <= 0.0051 &&
              Math.abs(coordinates[index * 2 + 1]! - point.y) <= 0.0051,
          ),
        "loop pointer paths must follow the public renderer points at current zoom and pan",
      );
    }
    const loop = cy.getElementById("loop");
    const source = loop.source().position();
    const midpoint = loop.midpoint();
    const expectedRadius = 1.4 * 110 * Math.cos((65 * Math.PI) / 360);
    expect(
      Math.abs(
        Math.hypot(midpoint.x - source.x, midpoint.y - source.y) -
          expectedRadius,
      ) < 1e-8 &&
        Number.parseFloat(loop.style("control-point-step-size")) === 110 &&
        Number.parseFloat(
          cy.getElementById("manual").style("control-point-step-size"),
        ) === 40 &&
        Number.parseFloat(
          cy.getElementById("de").style("control-point-step-size"),
        ) === 40,
      "only enlarged automatic loops should change the actual bundled renderer radius",
    );
    expect(
      applyCytoscapeRoutingMeta(cy, routes).length === 0,
      "unchanged loop sizes must perform no routing data refresh",
    );
    const refreshed: string[] = [];
    cy.on("style", (event) => refreshed.push(event.target.id()));
    routes.set("loop", { ...automatic, loopStepSizePx: 140 });
    const changed = applyCytoscapeRoutingMeta(cy, routes);
    refreshed.length = 0;
    expect(
      changed.length === 1 &&
        refreshCytoscapeGeometry(changed) === 2 &&
        refreshed.sort().join(",") === "loop,loop2",
      "a loop size change must refresh its loop group and leave remote geometry alone",
    );
    const current = loop.boundingBox();
    expect(
      current.x1 <= loop.midpoint().x &&
        current.x2 >= loop.midpoint().x &&
        current.y1 <= loop.midpoint().y &&
        current.y2 >= loop.midpoint().y,
      "resized loops must retain current bounds around the renderer midpoint",
    );
    const enlarged = readEdgeLabelHitboxes(cy, graph);
    const edgeSnapshot = createEdgeLabelHitboxSnapshot();
    const previousHitboxes = edgeSnapshot.reset(hitboxes);
    expect(
      edgeSnapshot.reset(enlarged) !== previousHitboxes,
      "loop geometry changes must reach memoized pointer overlays",
    );
    routes.set("loop", { ...automatic, loopStepSizePx: undefined });
    cy.getElementById("a").style({ width: 48, shape: "ellipse" });
    refreshCytoscapeGeometry(applyCytoscapeRoutingMeta(cy, routes));
    expect(
      loop.data("loopStepSize") === 40 &&
        Number.parseFloat(loop.style("control-point-step-size")) === 40 &&
        JSON.stringify(graph) === modelBefore,
      "restoring default loop sizes must clear transient enlargement without changing graph data",
    );
  } finally {
    cy.destroy();
  }
}

function verifyCachedRouteBounds() {
  const { cy, renderer } = createCalculationCanvas(fixture());
  try {
    const edge = cy.getElementById("ab");
    const original = { ...edge.boundingBox() };
    edge.data("controlPointDistances", [-160]);

    const immediate = { ...edge.boundingBox() };
    renderer.flushRenderedStyleQueue();
    const bent = edge.midpoint();
    const cached = edge.boundingBox();
    expect(
      bent.y < original.y1,
      "the bent route must extend beyond the original straight edge bounds",
    );
    expect(
      immediate.y1 <= bent.y &&
        immediate.y2 >= bent.y &&
        cached.y1 <= bent.y &&
        cached.y2 >= bent.y,
      "route bounds must contain the new midpoint before and after the renderer flush",
    );
    expect(
      refreshCytoscapeGeometry(cy.collection(edge)) === 1,
      "a single changed route must refresh one edge",
    );
    const current = edge.boundingBox();
    expect(
      current.y1 <= bent.y && current.y2 >= bent.y,
      "refresh must rebuild body and label bounds around the new route",
    );
    const graph = fixture();
    const synced = syncCytoscapeElements(cy, definitions(graph));
    refreshCytoscapeGeometry(synced.changedElements);
    renderer.flushRenderedStyleQueue();
    const restored = edge.boundingBox();
    expect(
      edge.midpoint().y === 0 &&
        restored.y1 === original.y1 &&
        restored.y2 === original.y2,
      "same-ID restoration must return both the route and bounds to straight",
    );
  } finally {
    cy.destroy();
  }
}

function verifyAffectedGeometry() {
  let graph = fixture();
  graph.edges.push({ id: "ab2", source: "a", target: "b", label: "2" });
  const { cy } = createCalculationCanvas(graph);
  try {
    const refreshed: string[] = [];
    cy.on("style", (event) => refreshed.push(event.target.id()));
    const stable = syncCytoscapeElements(cy, definitions(graph));
    expect(
      refreshCytoscapeGeometry(stable.changedElements) === 0 &&
        refreshed.length === 0,
      "an unchanged sync must perform no geometry/style refresh",
    );
    const edge = cy.getElementById("ab");
    edge.addClass("range-preview").select();
    const next = definitions(graph).map((definition) =>
      definition.data.id === "ab"
        ? {
            ...definition,
            data: { ...definition.data, controlPointDistances: [-64] },
          }
        : definition,
    );
    const synced = syncCytoscapeElements(cy, next);
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(synced.changedElements) === 2 &&
        refreshed.sort().join(",") === "ab,ab2",
      "an edge change must refresh its parallel group and leave remote geometry alone",
    );
    expect(
      cy.getElementById("ab") === edge &&
        edge.hasClass("range-preview") &&
        edge.selected(),
      "refresh must preserve edge identity, transient classes and selection",
    );
    const rewired = syncCytoscapeElements(
      cy,
      next.map((definition) =>
        definition.data.id === "ab"
          ? {
              ...definition,
              data: { ...definition.data, source: "d", target: "e" },
            }
          : definition,
      ),
    );
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(rewired.changedElements) === 3 &&
        refreshed.sort().join(",") === "ab,ab2,de",
      "a same-ID topology replacement must refresh the new edge and both parallel groups",
    );
    refreshCytoscapeGeometry(
      syncCytoscapeElements(cy, definitions(graph)).changedElements,
    );
    graph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "a" ? { ...node, y: 30 } : node,
      ),
    };
    const moved = syncCytoscapeElements(cy, definitions(graph));
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(moved.changedElements) === 4 &&
        refreshed.sort().join(",") === "a,ab,ab2,ac",
      "a node change must refresh that node and incident/parallel edges only",
    );
    const endpointBeforeWidth = cy.getElementById("ab").sourceEndpoint();
    cy.getElementById("a").style("width", 96);
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(cy.collection(cy.getElementById("a"))) === 4 &&
        cy.getElementById("ab").sourceEndpoint().x > endpointBeforeWidth.x &&
        refreshed.sort().join(",") === "a,ab,ab2,ac",
      "node width changes must refresh incident endpoints without touching remote edges",
    );
    graph = { ...graph, edges: graph.edges.filter((item) => item.id !== "ab") };
    const removed = syncCytoscapeElements(cy, definitions(graph));
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(removed.changedElements) === 1 &&
        refreshed.join(",") === "ab2",
      "removing one parallel edge must refresh its surviving sibling",
    );
    graph = {
      ...graph,
      edges: [
        ...graph.edges,
        { id: "la", source: "a", target: "a" },
        { id: "la2", source: "a", target: "a" },
      ],
    };
    const loops = syncCytoscapeElements(cy, definitions(graph));
    refreshed.length = 0;
    expect(
      refreshCytoscapeGeometry(loops.changedElements) === 2 &&
        refreshed.sort().join(",") === "la,la2",
      "new self-loop geometry must refresh just its loop group",
    );
  } finally {
    cy.destroy();
  }
}

function verifyLabelDimensions() {
  const graph = fixture();
  const { cy } = createCalculationCanvas(graph);
  try {
    cy.zoom(1.5);
    const hitboxes = readEdgeLabelHitboxes(cy, graph);
    const short = hitboxes.find((hitbox) => hitbox.id === "ab")!;
    const long = hitboxes.find((hitbox) => hitbox.id === "ac")!;
    expect(
      (short.labelWidth ?? 0) > 0 &&
        (short.labelWidth ?? 0) < 44 &&
        edgeLabelHitArea(short).width === 44 &&
        (short.labelHeight ?? 0) > 24 &&
        (long.labelWidth ?? 0) > 112 &&
        edgeLabelHitArea(long).width === long.labelWidth &&
        long.labelHeight === short.labelHeight,
      "zoomed label backgrounds must fit inside targets without a long-label width cap",
    );
    graph.settings.weighted = true;
    graph.edges[0]!.weight = "9";
    expect(
      readEdgeLabelHitboxes(cy, graph)[0]!.label === "1",
      "hitbox text must use the displayed explicit label before the fallback weight",
    );
    const edgeSnapshot = createEdgeLabelHitboxSnapshot();
    const previousHitboxes = edgeSnapshot.reset(hitboxes);
    expect(
      edgeSnapshot.reset(
        hitboxes.map((hitbox) =>
          hitbox.id === "ab" ? { ...hitbox, labelHeight: 60 } : hitbox,
        ),
      ) !== previousHitboxes,
      "reconciliation must propagate changes to rendered label dimensions",
    );
  } finally {
    cy.destroy();
  }
}

function verifyVisibleDeadline() {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const listeners = new Set<() => void>();
  const visibility = {
    hidden: true,
    addEventListener: (_type: "visibilitychange", listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: "visibilitychange", listener: () => void) =>
      listeners.delete(listener),
  };
  const clock = {
    now: () => now,
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++nextId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  };
  const advance = (duration: number) => {
    const end = now + duration;
    while (true) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].callback();
    }
    now = end;
  };
  const hidden = (value: boolean) => {
    visibility.hidden = value;
    [...listeners].forEach((listener) => listener());
  };
  let errors = 0;
  startVisibleTimeout(() => errors++, 10_000, visibility, clock);
  advance(60_000);
  expect(
    errors === 0 && timers.size === 0,
    "initial hidden time must not start a display deadline",
  );
  hidden(false);
  advance(4_000);
  hidden(true);
  advance(60_000);
  hidden(false);
  advance(5_999);
  expect(
    errors === 0,
    "hidden time must not consume the remaining visible display time",
  );
  advance(1);
  expect(
    errors === 1 && listeners.size === 0 && timers.size === 0,
    "ten visible seconds must report one error and release the listener/timer",
  );
  const stop = startVisibleTimeout(() => errors++, 10_000, visibility, clock);
  stop();
  advance(60_000);
  expect(
    errors === 1 && listeners.size === 0 && timers.size === 0,
    "a completed or unmounted canvas must cancel its old display deadline",
  );
}

function verifyRenderRequestCancellation() {
  const cy = cytoscape({ headless: true });
  const frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let request = 1;
  let ready = 0;
  const clock = {
    requestFrame: (callback: FrameRequestCallback) => {
      frames.set(++nextId, callback);
      return nextId;
    },
    cancelFrame: (id: number) => {
      frames.delete(id);
    },
  };
  const runFrames = () => {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback(0);
    }
  };
  try {
    const cancel = afterCytoscapeRender(
      cy,
      () => request === 1,
      () => ready++,
      clock,
    );
    cy.emit("render");
    cancel();
    runFrames();
    expect(
      ready === 0 && frames.size === 0,
      "cleanup must cancel an already scheduled reveal frame",
    );
    afterCytoscapeRender(
      cy,
      () => request === 1,
      () => ready++,
      clock,
    );
    cy.emit("render");
    request = 2;
    runFrames();
    expect(
      ready === 0,
      "an obsolete element request must not mark the current canvas ready",
    );
    afterCytoscapeRender(
      cy,
      () => request === 2,
      () => ready++,
      clock,
    );
    cy.emit("render");
    expect(
      ready === 0,
      "a renderer event must wait for the following frame before exposing hitboxes",
    );
    runFrames();
    expect(ready === 1, "the current painted request must complete once");
  } finally {
    cy.destroy();
  }
}

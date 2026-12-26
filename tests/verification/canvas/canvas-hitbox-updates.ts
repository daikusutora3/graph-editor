import {
  createCalculationCanvas,
  calculationElements,
} from "@/tests/fixtures/calculation-canvas";
import type { CollectionReturnValue, Position } from "cytoscape";
import { createStore } from "jotai/vanilla";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import {
  readNodeHitboxes,
  readEdgeLabelHitboxes,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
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
import { canvasGraph } from "../../fixtures/canvas-rendering";

const { expect, finish } = createVerification("Canvas hitbox updates");

verifyIncrementalHitboxes();
verifyImmutableModelHitboxes();

function verifyIncrementalHitboxes() {
  let graph = canvasGraph();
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
      syncCytoscapeElements(cy, calculationElements(graph)).changedElements,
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
      syncCytoscapeElements(cy, calculationElements(graph)).changedElements,
    );
    check("parallel removal");
    graph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "a" ? { ...node, label: "renamed" } : node,
      ),
    };
    syncCytoscapeElements(cy, calculationElements(graph));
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
      syncCytoscapeElements(cy, calculationElements(graph)).changedElements,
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
    const synced = syncCytoscapeElements(cy, calculationElements(graph));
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
      syncCytoscapeElements(cy, calculationElements(graph)).changedElements,
    );
    check("adapter catches up with model-only metadata");
    graph = { ...graph, settings: { ...graph.settings, weighted: false } };
    syncCytoscapeElements(cy, calculationElements(graph));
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

finish();

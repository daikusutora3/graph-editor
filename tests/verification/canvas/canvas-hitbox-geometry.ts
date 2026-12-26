import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import type { Core, EventObject } from "cytoscape";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import {
  readNodeHitboxes,
  readEdgeLabelHitboxes,
  readRenderedEdgeLabelPosition,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { createEdgeHitboxPath } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import { createRenderedHitboxReader } from "@/features/graph-editor/adapters/cytoscape/rendered-hitbox-reader";
import { canvasGraph } from "../../fixtures/canvas-rendering";

const { expect, finish } = createVerification("Canvas hitbox geometry");

verifyCoincidentEdgeHitboxes();
verifyHitboxInvalidationDeduplication();
verifyRepeatedHitboxGeometry();
verifyEqualGeometryAfterPan();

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
    ...canvasGraph(),
    edges: [
      ...canvasGraph().edges,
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

finish();

import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { snapPositionToNodeDragGrid } from "@/features/graph-editor/canvas/graph-canvas-html-node-drag";
import { createVerification } from "../assertions";
import { createCy, graphFixture } from "../../fixtures/cytoscape-elements";

const { expect, finish } = createVerification("Cytoscape elements");

verifyElementMapping();
verifyEdgeLabels();
verifyNodeLabelVisibility();
verifyNodeMappingDoesNotUseIsolatedState();
verifyIndependentUpdates();
verifyDiffSyncPreservesTransientClasses();
verifyDiffSyncCanSkipDraggedNodePositions();
verifyEdgeTopologyChangesAreRecreated();

verifyNodeDragGridSnapping();

function verifyElementMapping() {
  const elements = graphModelToCytoscapeElements(graphFixture());
  const nodeA = elements.find((element) => element.data?.id === "a");
  const edgeAb = elements.find((element) => element.data?.id === "ab");

  expect(nodeA?.group === "nodes", "node should map to a Cytoscape node");
  expect(
    String(nodeA?.classes).includes("color-yellow"),
    "node color should map to a class",
  );
  expect(
    nodeA?.position?.x === 0 && nodeA.position.y === 0,
    "node position should be preserved",
  );
  expect(
    nodeA?.data?.displayLabel === "A",
    "visible node labels should map to rendered label data",
  );
  expect(edgeAb?.group === "edges", "edge should map to a Cytoscape edge");
  expect(
    String(edgeAb?.classes).includes("directed"),
    "directed setting should map to edge class",
  );
  expect(
    edgeAb?.data?.label === "7",
    "weighted edge should use weight as label",
  );
  expect(
    String(edgeAb?.classes).includes("color-blue"),
    "edge color should map to a class",
  );
  expect(
    Array.isArray(edgeAb?.data?.controlPointDistances) &&
      Array.isArray(edgeAb.data.controlPointWeights),
    "edge routing should map control-point arrays into Cytoscape data",
  );
}

function verifyEdgeLabels() {
  const graph = graphFixture();
  for (const [weighted, label, weight, expected] of [
    [true, undefined, undefined, "1"],
    [true, "", "7", ""],
    [true, "name", "7", "name"],
    [false, undefined, "7", ""],
    [false, "name", "7", "name"],
  ] as const) {
    graph.settings.weighted = weighted;
    const edge = graph.edges[0]!;
    edge.label = label;
    edge.weight = weight;
    const data = graphModelToCytoscapeElements(graph).find(
      (element) => element.group === "edges",
    )?.data;
    expect(
      data?.label === expected,
      `edge label for weighted=${weighted}, label=${JSON.stringify(label)}, weight=${weight}`,
    );
  }
}

function verifyNodeLabelVisibility() {
  const graph = graphFixture();
  const elements = graphModelToCytoscapeElements({
    ...graph,
    settings: { ...graph.settings, showNodeLabels: false },
  });
  const nodeA = elements.find((element) => element.data?.id === "a");

  expect(
    nodeA?.data?.label === "A" && nodeA.data.displayLabel === "",
    "hidden node labels should preserve their value while rendering empty text",
  );
}

function verifyNodeDragGridSnapping() {
  expect(
    JSON.stringify(snapPositionToNodeDragGrid({ x: 13, y: 35 })) ===
      JSON.stringify({ x: 24, y: 24 }),
    "node drag snapping should align positions to the 24px canvas grid",
  );
  expect(
    JSON.stringify(snapPositionToNodeDragGrid({ x: -13, y: -35 })) ===
      JSON.stringify({ x: -24, y: -24 }),
    "node drag snapping should handle negative coordinates",
  );
}

function verifyNodeMappingDoesNotUseIsolatedState() {
  const graph: GraphModel = {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "isolated", label: "I", order: 0, x: 0, y: 0 },
      { id: "connected-a", label: "A", order: 1, x: 120, y: 0 },
      { id: "connected-b", label: "B", order: 2, x: 240, y: 0 },
    ],
    edges: [{ id: "ab", source: "connected-a", target: "connected-b" }],
  };
  const elements = graphModelToCytoscapeElements(graph);
  const isolatedNode = elements.find(
    (element) => element.data?.id === "isolated",
  );
  const connectedNode = elements.find(
    (element) => element.data?.id === "connected-a",
  );

  expect(
    !String(isolatedNode?.classes ?? "").includes("isolated") &&
      !("isolated" in (isolatedNode?.data ?? {})),
    "isolated nodes should not emit a no-op isolated class or data flag",
  );
  expect(
    !String(connectedNode?.classes ?? "").includes("isolated") &&
      !("isolated" in (connectedNode?.data ?? {})),
    "connected nodes should not emit isolated state either",
  );
}

function verifyIndependentUpdates() {
  const graph = graphFixture();
  const cy = createCy(graph);
  try {
    const node = cy.getElementById("a");
    node.addClass("range-preview");
    const events: string[] = [];
    cy.on("position data class", (event) => events.push(event.type));
    const sync = () => {
      events.length = 0;
      return syncCytoscapeElements(cy, graphModelToCytoscapeElements(graph));
    };
    graph.nodes[0]!.x += 24;
    expect(
      sync().updated === 1 && events.join() === "position",
      "A move only changes position, even with a temporary preview class",
    );
    graph.nodes[0]!.label = "renamed";
    expect(
      sync().updated === 1 && events.join() === "data",
      "A label change does not write the position again",
    );
    graph.settings.directed = false;
    expect(
      sync().updated === 1 && events.join() === "class",
      "Toggling arrowheads can change just the edge classes",
    );
    expect(
      sync().updated === 0 &&
        events.length === 0 &&
        node.hasClass("range-preview"),
      "A repeated update preserves transient classes without notifying the renderer",
    );
  } finally {
    cy.destroy();
  }
}

function verifyDiffSyncPreservesTransientClasses() {
  const cy = createCy(graphFixture());

  try {
    cy.getElementById("a").addClass("edge-source label-editing range-preview");
    cy.getElementById("ab").addClass("label-editing range-preview");

    const nextGraph = {
      ...graphFixture(),
      nodes: [
        { ...graphFixture().nodes[0], label: "A2", color: "green" as const },
        graphFixture().nodes[1],
      ],
      edges: [{ ...graphFixture().edges[0], color: "pink" as const }],
    };
    const result = syncCytoscapeElements(
      cy,
      graphModelToCytoscapeElements(nextGraph),
    );
    const nodeA = cy.getElementById("a");
    const edgeAb = cy.getElementById("ab");

    expect(result.updated >= 2, "sync should update changed elements");
    expect(
      nodeA.hasClass("color-green") && !nodeA.hasClass("color-yellow"),
      "sync should replace model-owned node color classes",
    );
    expect(
      nodeA.hasClass("edge-source") &&
        nodeA.hasClass("label-editing") &&
        nodeA.hasClass("range-preview"),
      "sync should preserve transient node classes",
    );
    expect(
      edgeAb.hasClass("color-pink") && !edgeAb.hasClass("color-blue"),
      "sync should replace model-owned edge color classes",
    );
    expect(
      edgeAb.hasClass("label-editing") && edgeAb.hasClass("range-preview"),
      "sync should preserve transient edge classes",
    );
  } finally {
    cy.destroy();
  }
}

function verifyDiffSyncCanSkipDraggedNodePositions() {
  const cy = createCy(graphFixture());

  try {
    cy.getElementById("a").position({ x: 99, y: 101 });

    const nextGraph = {
      ...graphFixture(),
      nodes: [
        { ...graphFixture().nodes[0], x: 240, y: 260 },
        { ...graphFixture().nodes[1], x: 300, y: 320 },
      ],
    };
    syncCytoscapeElements(
      cy,
      graphModelToCytoscapeElements(nextGraph),
      new Set(["a"]),
    );
    const skippedPosition = cy.getElementById("a").position();
    const syncedPosition = cy.getElementById("b").position();

    expect(
      skippedPosition.x === 99 && skippedPosition.y === 101,
      "sync should not overwrite the active drag preview position",
    );
    expect(
      syncedPosition.x === 300 && syncedPosition.y === 320,
      "sync should continue updating non-dragged node positions",
    );
  } finally {
    cy.destroy();
  }
}

function verifyEdgeTopologyChangesAreRecreated() {
  const cy = createCy(graphFixture());

  try {
    const nextGraph = {
      ...graphFixture(),
      edges: [{ ...graphFixture().edges[0], source: "b", target: "a" }],
    };
    const result = syncCytoscapeElements(
      cy,
      graphModelToCytoscapeElements(nextGraph),
    );
    const edge = cy.getElementById("ab");

    expect(
      result.recreated === 1,
      "source/target changes should recreate edge",
    );
    expect(edge.data("source") === "b", "recreated edge should use new source");
    expect(edge.data("target") === "a", "recreated edge should use new target");
  } finally {
    cy.destroy();
  }
}

finish();

import {
  createCytoscapeRoutingTask,
  syncCytoscapeEdgeRoutingData,
} from "@/tests/fixtures/cytoscape-routing";
import { computeCytoscapeEdgeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import { createCy } from "../../fixtures/cytoscape-elements";

const { expect, finish } = createVerification("Cytoscape routing");

verifyEdgeRoutingCanFollowDraggedNodePositions();
verifyInteractiveRoutingRechecksDepartedObstacles();
verifyInteractiveRoutingSlicesAndPillObstacles();
verifySelfLoopRoutingCanFollowDraggedNodePositions();
verifyEdgeRoutingSyncPreservesModelData();
verifyEdgeRoutingSyncCanRestorePreviewData();

function verifyInteractiveRoutingSlicesAndPillObstacles() {
  const graph: GraphModel = {
    ...createEmptyGraphModel({ autoEdgeRouting: true }),
    nodes: [
      { id: "a", order: 0, label: "A", x: 0, y: 0 },
      { id: "b", order: 1, label: "B", x: 200, y: 0 },
      { id: "pill", order: 2, label: "W".repeat(100), x: 650, y: 200 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", routing: { bowPx: 0 } }],
  };
  for (const [beforeY, afterY, shouldReroute] of [
    [200, 83.9999, true],
    [200, 84.0001, false],
    [83.9999, 200, true],
  ] as const) {
    const before = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "pill" ? { ...node, y: beforeY } : node,
      ),
    };
    const previous = computeCytoscapeEdgeRoutingMeta(before);
    const cy = createCy(before, { edgeRoutingMeta: previous });
    try {
      cy.getElementById("pill").position({ x: 650, y: afterY });
      const task = createCytoscapeRoutingTask(
        cy,
        before,
        { mode: "quality" },
        {
          movedNodeIds: new Set(["pill"]),
          previousMeta: previous,
        },
      );
      let step = task.next();
      expect(
        !step.done,
        "interactive routing should yield before checking moved obstacle distances",
      );
      let yieldCount = 1;
      while (!step.done) {
        step = task.next();
        if (!step.done) yieldCount++;
      }
      expect(
        (step.value.get("ab") !== previous.get("ab")) === shouldReroute,
        "interactive pruning should include old and new wide capsule boundaries at the reroute distance",
      );
      expect(
        yieldCount > 1,
        "interactive routing should retain sliced progress after obstacle classification",
      );
      expect(
        before.nodes.every((node) => !("measuredWidth" in node)),
        "interactive obstacle width caches must remain outside the editable model",
      );
    } finally {
      cy.destroy();
    }
  }
}

function verifyEdgeRoutingCanFollowDraggedNodePositions() {
  const graph = edgeRoutingFixture();
  const cy = createCy(graph);

  try {
    const edge = cy.getElementById("ab");
    const initialBow = edge.data("bow");

    cy.getElementById("c").position({ x: 60, y: 140 });
    syncCytoscapeEdgeRoutingData(cy, graph, { mode: "quality" });

    expect(
      initialBow !== edge.data("bow") && edge.data("bow") === 0,
      "edge routing preview should use current Cytoscape node positions during drag",
    );
  } finally {
    cy.destroy();
  }
}

function verifyInteractiveRoutingRechecksDepartedObstacles() {
  const base = createEmptyGraphModel();
  const graph: GraphModel = {
    ...base,
    settings: { ...base.settings, autoEdgeRouting: true },
    nodes: [
      { id: "a", order: 0, label: "A", x: 0, y: 0 },
      { id: "b", order: 1, label: "B", x: 200, y: 0 },
      { id: "c", order: 2, label: "C", x: 100, y: 0 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", routing: { bowPx: 0 } }],
  };
  const cy = createCy(graph);
  const movedNodeIds = new Set(["c"]);
  const route = (
    model: GraphModel,
    previousMeta: ReturnType<typeof computeCytoscapeEdgeRoutingMeta>,
  ) => {
    const task = createCytoscapeRoutingTask(
      cy,
      model,
      { mode: "quality" },
      {
        movedNodeIds,
        previousMeta,
      },
    );
    let step = task.next();
    while (!step.done) step = task.next();
    return step.value;
  };

  try {
    const obstructed = computeCytoscapeEdgeRoutingMeta(graph, {
      mode: "quality",
    });
    expect(
      obstructed.get("ab")?.status === "unresolved",
      "a manually straight edge through another node should be unresolved",
    );
    cy.getElementById("c").position({ x: 100, y: 300 });
    const departed = route(graph, obstructed);
    expect(
      departed.get("ab")?.status === "ready" && departed.get("ab")?.bowPx === 0,
      "a departed obstacle should clear the status without changing the manual straight route",
    );

    const initialClearGraph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "c" ? { ...node, y: 300 } : node,
      ),
    };
    cy.getElementById("c").position({ x: 100, y: 0 });
    const intermediate = route(initialClearGraph, departed);
    expect(
      intermediate.get("ab")?.status === "unresolved",
      "moving an obstacle onto a manual straight edge should mark it unresolved",
    );
    cy.getElementById("c").position({ x: 100, y: 300 });
    const clearAgain = route(initialClearGraph, intermediate);
    expect(
      clearAgain.get("ab")?.status === "ready",
      "an unresolved intermediate result should be rechecked when both initial and current positions are far from the edge",
    );
    const pending = new Map(
      [...clearAgain].map(([id, meta]) => [
        id,
        { ...meta, status: "pending" as const },
      ]),
    );
    cy.getElementById("c").position({ x: 100, y: 400 });
    expect(
      route(initialClearGraph, pending).get("ab")?.status === "ready",
      "an unfinished intermediate route should also be rechecked outside the moved obstacle's proximity",
    );
  } finally {
    cy.destroy();
  }
}

function verifySelfLoopRoutingCanFollowDraggedNodePositions() {
  const graph = selfLoopRoutingFixture();
  const cy = createCy(graph);

  try {
    const edge = cy.getElementById("aa");
    const initialLoopDirection = edge.data("loopDirection");

    cy.getElementById("b").position({ x: -30, y: -30 });
    syncCytoscapeEdgeRoutingData(cy, graph, { mode: "quality" });

    expect(
      initialLoopDirection !== edge.data("loopDirection"),
      "self-loop routing preview should use current Cytoscape node positions during drag",
    );
  } finally {
    cy.destroy();
  }
}

function verifyEdgeRoutingSyncPreservesModelData() {
  const graph = edgeRoutingFixture();
  const cy = createCy(graph);

  try {
    const edge = cy.getElementById("ab");

    cy.getElementById("c").position({ x: 60, y: 140 });
    syncCytoscapeEdgeRoutingData(cy, graph, { mode: "quality" });

    expect(edge.data("source") === "a", "routing sync should keep source");
    expect(edge.data("target") === "b", "routing sync should keep target");
    expect(edge.data("label") === "1", "routing sync should keep label");
    expect(edge.data("weight") === "1", "routing sync should keep weight");
    expect(edge.data("color") === "blue", "routing sync should keep color");
  } finally {
    cy.destroy();
  }
}

function verifyEdgeRoutingSyncCanRestorePreviewData() {
  const graph = edgeRoutingFixture();
  const cy = createCy(graph);

  try {
    const edge = cy.getElementById("ab");
    const initialBow = edge.data("bow");

    cy.getElementById("c").position({ x: 60, y: 140 });
    syncCytoscapeEdgeRoutingData(cy, graph, { mode: "quality" });
    cy.getElementById("c").position({ x: 60, y: 5 });
    syncCytoscapeEdgeRoutingData(cy, graph, { mode: "quality" });

    expect(
      edge.data("bow") === initialBow,
      "routing sync should be reversible when preview positions are restored",
    );
  } finally {
    cy.destroy();
  }
}

function edgeRoutingFixture(): GraphModel {
  return {
    ...createEmptyGraphModel({
      weighted: true,
    }),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 120, y: 0 },
      { id: "c", label: "C", order: 2, x: 60, y: 5 },
    ],
    edges: [
      {
        id: "ab",
        source: "a",
        target: "b",
        weight: "1",
        color: "blue",
      },
    ],
  };
}

function selfLoopRoutingFixture(): GraphModel {
  return {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 120, y: 0 },
    ],
    edges: [{ id: "aa", source: "a", target: "a" }],
  };
}

finish();

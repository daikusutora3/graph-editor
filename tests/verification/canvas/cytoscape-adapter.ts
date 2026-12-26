import {
  createCytoscapeRoutingTask,
  syncCytoscapeEdgeRoutingData,
} from "@/tests/fixtures/cytoscape-routing";
import { readFileSync } from "node:fs";
import {
  NODE_FONT_PX,
  NODE_SIZE_PX,
} from "@/features/graph-editor/core/graph/node-size";
import cytoscape, { type Core } from "cytoscape";

import {
  createGraphCanvasStylesheet,
  type GraphCanvasPalette,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-styles";
import {
  nodeDisplayLabel,
  graphModelToCytoscapeElements,
  type CytoscapeElementOptions,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { computeCytoscapeEdgeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import { refreshCytoscapeStyle } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  nextCanvasButtonZoomLevel,
  renderedPointInsideViewport,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-viewport";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createEdgeHitboxPath } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import { snapPositionToNodeDragGrid } from "@/features/graph-editor/canvas/graph-canvas-html-node-drag";
import {
  createEdgeLabelHitboxSnapshot,
  createNodeHitboxSnapshot,
} from "@/features/graph-editor/adapters/cytoscape/hitbox-reconciliation";
import type {
  EdgeLabelHitbox,
  NodeHitbox,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { readEdgeLabelHitboxes } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Cytoscape adapter");

verifyElementMapping();
verifyNodeLabelVisibility();
verifyNodeMappingDoesNotUseIsolatedState();
verifyDiffSyncPreservesTransientClasses();
verifyDiffSyncCanSkipDraggedNodePositions();
verifyEdgeTopologyChangesAreRecreated();
verifyEdgeRoutingCanFollowDraggedNodePositions();
verifyInteractiveRoutingRechecksDepartedObstacles();
verifyInteractiveRoutingSlicesAndPillObstacles();
verifySelfLoopRoutingCanFollowDraggedNodePositions();
verifyEdgeRoutingSyncPreservesModelData();
verifyEdgeRoutingSyncCanRestorePreviewData();
verifyViewportRescuePointDetection();
verifyButtonZoomLevels();
verifySelectionAndArrowStyles();
verifyEdgeHitboxPaths();
verifyNodeDragGridSnapping();
verifyHitboxReconciliation();
verifySharedEndpointSnapshots();

finish();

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

function verifySharedEndpointSnapshots() {
  let sourceX = 0;
  let sourceWidth = 48;
  let zoom = 1;
  const reads = new Map<string, number>();
  const record = (key: string) => reads.set(key, (reads.get(key) ?? 0) + 1);
  const node = (id: string, x: number) => ({
    id: () => id,
    renderedPosition: () => {
      record(`${id}:position`);
      return { x: id === "a" ? sourceX : x, y: 0 };
    },
    renderedOuterWidth: () => {
      record(`${id}:width`);
      return id === "a" ? sourceWidth : 48;
    },
    renderedOuterHeight: () => {
      record(`${id}:height`);
      return 48;
    },
  });
  const a = node("a", 0);
  const b = node("b", 100);
  const edge = (id: string) => ({
    id: () => id,
    source: () => a,
    target: () => b,
    renderedMidpoint: () => ({ x: 50, y: 0 }),
    renderedBoundingBox: () => ({
      x1: 45,
      y1: -13,
      x2: 55,
      y2: 13,
      w: 10,
      h: 26,
    }),
    data: (key: string) => {
      if (key === "controlPointDistances") return [10];
      if (key === "controlPointWeights") return [0.5];
      return undefined;
    },
  });
  const cy = {
    zoom: () => zoom,
    edges: () => [edge("ab"), edge("ab2")],
  } as unknown as Core;
  const graph = graphFixture();
  graph.edges.push({ id: "ab2", source: "a", target: "b" });
  const first = readEdgeLabelHitboxes(cy, graph);
  expect(
    first.length === 2 && [...reads.values()].every((count) => count === 1),
    "shared endpoints should read each node's rendered geometry once per snapshot",
  );
  expect(
    first.every(
      (hitbox) => hitbox.sourceLabel === "A" && hitbox.targetLabel === "B",
    ),
    "edge targets carry the labels of both ends for their accessible names",
  );
  sourceX = 12;
  sourceWidth = 96;
  zoom = 2;
  const second = readEdgeLabelHitboxes(cy, graph);
  expect(
    second.every(
      (hitbox) =>
        hitbox.sourceX === 12 &&
        hitbox.sourceWidth === 96 &&
        hitbox.controlPointDistancesPx?.[0] === 20,
    ),
    "new snapshots must reflect moved, resized and zoomed endpoints",
  );
  expect(
    [...reads.values()].every((count) => count === 2),
    "endpoint geometry must be refreshed on every snapshot",
  );
}

function verifyHitboxReconciliation() {
  const node: NodeHitbox = {
    id: "a",
    label: "A",
    x: 0,
    y: 0,
    width: 50,
    height: 50,
  };
  const secondNode: NodeHitbox = { ...node, id: "b" };
  const nodeSnapshot = createNodeHitboxSnapshot();
  const nodes = nodeSnapshot.reset([node, secondNode]);
  expect(
    nodeSnapshot.reset(nodes.map((item) => ({ ...item }))) === nodes,
    "unchanged hitboxes should retain their array reference",
  );
  const movedNode = { ...node, x: 10 };
  const moved = nodeSnapshot.reset([movedNode, { ...secondNode }]);
  expect(
    moved !== nodes && moved[0] === movedNode && moved[1] === secondNode,
    "moving one node should preserve every other node reference",
  );
  for (const size of ["width", "height"] as const) {
    const resized = { ...node, [size]: 75 };
    nodeSnapshot.reset(nodes);
    expect(
      nodeSnapshot.reset([resized, { ...secondNode }])[0] === resized,
      `a new ${size} should replace the hitbox`,
    );
  }
  nodeSnapshot.reset(nodes);
  const reordered = nodeSnapshot.reset([{ ...secondNode }, { ...node }]);
  expect(
    reordered[0] === secondNode && reordered[1] === node,
    "reordering hitboxes should retain references by ID",
  );
  expect(
    nodeSnapshot.reset([{ ...secondNode }])[0] === secondNode,
    "deleting a hitbox should retain the surviving reference",
  );
  const edge: EdgeLabelHitbox = {
    id: "ab",
    isLoop: false,
    label: "",
    sourceLabel: "A",
    targetLabel: "B",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 100,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 50,
    y: 50,
    bowPx: 0,
    controlPointDistancesPx: [0],
    controlPointWeights: [0.5],
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
    loopStepSizePx: 40,
    loopPoints: [{ x: 1, y: 2 }],
  };
  const secondEdge = { ...edge, id: "ba" };
  const edgeSnapshot = createEdgeLabelHitboxSnapshot();
  const edges = edgeSnapshot.reset([edge, secondEdge]);
  expect(
    edgeSnapshot.reset(
      edges.map((item) => ({
        ...item,
        controlPointDistancesPx: [...item.controlPointDistancesPx!],
        controlPointWeights: [...item.controlPointWeights!],
        loopPoints: item.loopPoints?.map((point) => ({ ...point })),
      })),
    ) === edges,
    "equal numeric geometry arrays should retain existing hitbox references",
  );
  for (const update of [
    { isLoop: true },
    { label: "new" },
    { sourceLabel: "new" },
    { targetLabel: "new" },
    { sourceX: 1 },
    { sourceY: 1 },
    { targetX: 101 },
    { targetY: 101 },
    { sourceWidth: 49 },
    { targetWidth: 49 },
    { nodeHeight: 49 },
    { x: 51 },
    { y: 51 },
    { bowPx: 1 },
    { loopDirectionDeg: 45 },
    { loopSweepDeg: 90 },
    { loopStepSizePx: 80 },
    { loopPoints: [{ x: 2, y: 2 }] },
    { loopPoints: undefined },
    { controlPointDistancesPx: [1] },
    { controlPointWeights: [0.6] },
    { controlPointWeights: undefined },
  ] satisfies Partial<EdgeLabelHitbox>[]) {
    const changedEdge = { ...edge, ...update };
    edgeSnapshot.reset(edges);
    const reconciled = edgeSnapshot.reset([changedEdge, { ...secondEdge }]);
    expect(
      reconciled[0] === changedEdge && reconciled[1] === secondEdge,
      `changing ${Object.keys(update)[0]} should update that edge only`,
    );
  }
}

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

function verifyViewportRescuePointDetection() {
  const viewport = { x1: 280, y1: 0, x2: 1200, y2: 800 };

  expect(
    renderedPointInsideViewport({ x: 300, y: 40 }, viewport),
    "node centers inside the usable viewport should be treated as visible",
  );
  expect(
    renderedPointInsideViewport({ x: 275, y: 40 }, viewport),
    "node centers just outside the usable viewport should use a small tolerance",
  );
  expect(
    !renderedPointInsideViewport({ x: 260, y: 40 }, viewport),
    "node centers hidden well under the sidebar should not be treated as visible",
  );
  expect(
    !renderedPointInsideViewport({ x: 1220, y: 40 }, viewport),
    "node centers hidden well beyond the right rail should not be treated as visible",
  );
}

function verifyButtonZoomLevels() {
  expect(
    nextCanvasButtonZoomLevel(1.1, -1) === 1,
    "zoom-out from 110% should return to 100%",
  );
  expect(
    nextCanvasButtonZoomLevel(1.0000000000000002, 1) === 1.1,
    "zoom-in should tolerate tiny floating-point noise around 100%",
  );
  expect(
    nextCanvasButtonZoomLevel(MIN_CANVAS_ZOOM, -1) === MIN_CANVAS_ZOOM,
    "zoom-out should clamp to minimum zoom",
  );
  expect(
    nextCanvasButtonZoomLevel(MAX_CANVAS_ZOOM, 1) === MAX_CANVAS_ZOOM,
    "zoom-in should clamp to maximum zoom",
  );
}

function verifySelectionAndArrowStyles() {
  const palette = {
    selectionBoxBorder: "#000",
    selectionBoxFill: "#000",
    node: "#000",
    nodeBorder: "#000",
    nodeText: "#000",
    nodeWhite: "#000",
    nodeBlack: "#000",
    nodeRed: "#000",
    nodeYellow: "#000",
    nodeBlue: "#000",
    nodeGreen: "#000",
    nodePink: "#000",
    edge: "#000",
    edgeWhite: "#000",
    edgeBlack: "#000",
    edgeRed: "#000",
    edgeYellow: "#000",
    edgeBlue: "#000",
    edgeGreen: "#000",
    edgePink: "#000",
    labelBg: "#000",
    active: "#000",
    selectionRing: "#00f",
    selectedNode: "#000",
    selectedNodeText: "#000",
    activeOpacity: 0.4,
    fontFamily: "sans-serif",
    nodeSize: 48,
    nodeFontSize: 16,
    edgeFontSize: 14,
    labelPadding: 4,
  } satisfies GraphCanvasPalette;
  const stylesheet = createGraphCanvasStylesheet(palette, 1.5) as Array<{
    selector: string;
    style: Record<string, unknown>;
  }>;
  expect(
    !stylesheet.some((rule) => rule.selector === "node.label-editing"),
    "a node being renamed stays visible; it draws the draft itself",
  );
  const styledCy = cytoscape({
    elements: graphModelToCytoscapeElements(graphFixture()),
    headless: true,
    styleEnabled: true,
    style: stylesheet,
    layout: { name: "preset", fit: false },
  });
  try {
    const renamed = styledCy.getElementById("a");
    renamed.select();
    const width = () => parseFloat(String(renamed.style("width")));
    const original = width();
    renamed.data("displayLabel", "feafeafeafeaf");
    const long = width();
    renamed.data("displayLabel", "fe");
    const short = width();
    renamed.data(
      "displayLabel",
      nodeDisplayLabel(String(renamed.data("label")), true),
    );
    expect(
      long > original && short < long && width() === original,
      "the renamed node resizes with the draft and returns to its model label",
    );
    expect(
      nodeDisplayLabel("A", false) === "" &&
        nodeDisplayLabel("A", true) === "A",
      "restoring respects the show-labels setting",
    );

    const edge = styledCy.getElementById("ab");
    const ownLook = () =>
      ["width", "line-color", "target-arrow-color"]
        .map((property) => String(edge.style(property)))
        .join(" / ");
    const arrowWidth = () => 8.7 * Number(edge.style("arrow-scale"));
    const outlineWidth = () =>
      parseFloat(String(edge.style("line-outline-width")));
    const unselected = ownLook();
    const unselectedArrowWidth = arrowWidth();
    expect(outlineWidth() === 0, "unselected edges have no outline");
    edge.select();
    expect(
      ownLook() === unselected &&
        outlineWidth() === 4 &&
        String(edge.style("line-outline-color")) === "rgb(0,0,255)" &&
        String(edge.style("color")) === "rgb(0,0,255)" &&
        Number(edge.style("underlay-opacity")) === 0,
      "selected edges keep their color and width inside a ring-colored outline",
    );
    const standsOut = () =>
      Math.abs(arrowWidth() - unselectedArrowWidth - outlineWidth()) < 1e-6;
    expect(
      standsOut(),
      "arrowheads stand out from the outline as far as from an unselected line",
    );

    const selected = styledCy.elements(":selected");
    const ringWidth = () => parseFloat(String(renamed.style("outline-width")));
    const ringOffset = () =>
      parseFloat(String(renamed.style("outline-offset")));
    expect(
      ringWidth() === 2 && ringOffset() === 2,
      "selected nodes have a ring separated from their own border",
    );
    for (const zoom of [0.75, 0.4, 0.17, 0.04]) {
      styledCy.zoom(zoom);
      refreshCytoscapeStyle(selected);
      expect(
        [ringWidth(), ringOffset(), outlineWidth() / 2].every(
          (size) => size * zoom >= 1.5 - 1e-6 && size * zoom < 2.2,
        ) && standsOut(),
        `the selection stays visible at a zoom of ${zoom}`,
      );
    }
  } finally {
    styledCy.destroy();
  }
  expect(
    stylesheet.find((rule) => rule.selector === "edge:loop")?.style[
      "control-point-step-size"
    ] === "data(loopStepSize)" &&
      stylesheet.find((rule) => rule.selector === "edge")?.style[
        "control-point-step-size"
      ] === undefined,
    "transient loop sizing must leave ordinary edge control-point defaults unchanged",
  );

  const selectedNodeStyle = stylesheet.find(
    (rule) => rule.selector === "node:selected",
  )?.style;
  expect(
    selectedNodeStyle !== undefined &&
      ["background-color", "border-color", "color", "text-outline-color"].every(
        (property) => !(property in selectedNodeStyle),
      ),
    "selection should preserve the node's chosen colours and label contrast",
  );
  expect(
    selectedNodeStyle?.["underlay-color"] === palette.active &&
      Number(selectedNodeStyle?.["underlay-opacity"]) > 0 &&
      Number(selectedNodeStyle?.["underlay-padding"]) > 0,
    "selected nodes should remain identifiable by an outside halo",
  );
  expect(
    selectedNodeStyle?.["outline-color"] === palette.selectionRing,
    "selected nodes should have a ring in the color of the selection",
  );

  expect(
    stylesheet.find((rule) => rule.selector === "edge")?.style[
      "arrow-scale"
    ] === 1.5,
    "large arrow setting should scale directed edge arrowheads",
  );
  const previewArrowScale = Number(
    stylesheet.find((rule) => rule.selector === "edge.range-preview")?.style[
      "arrow-scale"
    ],
  );

  const expectedPreviewArrowScale = 1.5 * (2.5 / 3.5);
  expect(
    Math.abs(previewArrowScale - expectedPreviewArrowScale) <
      Number.EPSILON * 2,
    "previewed edges should preserve the configured arrowhead size",
  );
}

function verifyEdgeHitboxPaths() {
  const curvedPath = createEdgeHitboxPath({
    id: "curved",
    isLoop: false,
    label: "",
    sourceLabel: "",
    targetLabel: "",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 0,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 50,
    y: 20,
    bowPx: 32,
    controlPointDistancesPx: [32, 48],
    controlPointWeights: [0.3, 0.7],
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
  });

  expect(
    curvedPath.match(/Q/g)?.length === 2,
    "curved edge hitboxes should follow every quadratic segment",
  );

  const loopPath = createEdgeHitboxPath({
    id: "loop",
    isLoop: true,
    label: "",
    sourceLabel: "",
    targetLabel: "",
    sourceX: 20,
    sourceY: 20,
    targetX: 20,
    targetY: 20,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 40,
    y: 0,
    bowPx: 0,
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
  });

  const loopCoordinates = loopPath.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  expect(
    loopPath.includes("C") &&
      loopCoordinates[2] < 20 &&
      loopCoordinates[3] < 20 &&
      loopCoordinates[4] < 20 &&
      loopCoordinates[5] < 20,
    "loop edge hitboxes should follow Cytoscape's upper-left direction",
  );
}

function createCy(
  graph: GraphModel,
  options: CytoscapeElementOptions = {},
): Core {
  return cytoscape({
    elements: graphModelToCytoscapeElements(graph, options),
    headless: true,
    layout: { name: "preset", fit: false },
  });
}

function graphFixture(): GraphModel {
  return {
    ...createEmptyGraphModel({
      directed: true,
      weighted: true,
    }),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0, color: "yellow" },
      { id: "b", label: "B", order: 1, x: 120, y: 0 },
    ],
    edges: [
      {
        id: "ab",
        source: "a",
        target: "b",
        weight: "7",
        color: "blue",
      },
    ],
  };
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

{
  const css = readFileSync(
    new URL("../../../app/globals.css", import.meta.url),
    "utf8",
  );
  const cssPx = (name: string) => {
    const match = css.match(new RegExp(`${name}:\\s*([0-9.]+)(rem|px)`));
    if (!match) return null;
    return parseFloat(match[1]) * (match[2] === "rem" ? 16 : 1);
  };
  expect(
    cssPx("--canvas-node-size") === NODE_SIZE_PX &&
      cssPx("--canvas-node-font") === NODE_FONT_PX,
    "globals.css --canvas-node-size/--canvas-node-font must match core/graph/node-size",
  );
}

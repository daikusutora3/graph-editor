import {
  createCalculationCanvas,
  calculationElements,
} from "@/tests/fixtures/calculation-canvas";
import type { CollectionReturnValue } from "cytoscape";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import {
  edgeLabelHitArea,
  readNodeHitboxes,
  readEdgeLabelHitboxes,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { createEdgeLabelHitboxSnapshot } from "@/features/graph-editor/adapters/cytoscape/hitbox-reconciliation";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import { canvasGraph } from "../../fixtures/canvas-rendering";

const { expect, finish } = createVerification("Canvas render geometry");

verifyCachedRouteBounds();
verifyAffectedGeometry();
verifyParallelGeometryExpansion();
verifyBulkElementRemoval();
verifyLabelDimensions();

function verifyBulkElementRemoval() {
  const graph: GraphModel = {
    ...canvasGraph(),
    settings: {
      ...canvasGraph().settings,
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
    const synced = syncCytoscapeElements(
      current,
      calculationElements(nextGraph),
    );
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
    syncCytoscapeElements(current, calculationElements(nextGraph));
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
    ...canvasGraph(),
    settings: {
      ...canvasGraph().settings,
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
    refresh(
      syncCytoscapeElements(current, calculationElements(graph))
        .changedElements,
    );
    refreshReference(
      syncCytoscapeElements(reference, calculationElements(graph))
        .changedElements,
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
        syncCytoscapeElements(current, calculationElements(graph))
          .changedElements,
      ) === 2 && expanded[0] === 1,
      "adding a self-loop expands only its current loop group",
    );
    refreshReference(
      syncCytoscapeElements(reference, calculationElements(graph))
        .changedElements,
    );
    compare("self-loop addition");
    graph = {
      ...graph,
      edges: graph.edges.filter((edge) => edge.id !== "parallel0"),
    };
    refresh(
      syncCytoscapeElements(current, calculationElements(graph))
        .changedElements,
    );
    refreshReference(
      syncCytoscapeElements(reference, calculationElements(graph))
        .changedElements,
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

function verifyCachedRouteBounds() {
  const { cy, renderer } = createCalculationCanvas(canvasGraph());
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
    const graph = canvasGraph();
    const synced = syncCytoscapeElements(cy, calculationElements(graph));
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
  let graph = canvasGraph();
  graph.edges.push({ id: "ab2", source: "a", target: "b", label: "2" });
  const { cy } = createCalculationCanvas(graph);
  try {
    const refreshed: string[] = [];
    cy.on("style", (event) => refreshed.push(event.target.id()));
    const stable = syncCytoscapeElements(cy, calculationElements(graph));
    expect(
      refreshCytoscapeGeometry(stable.changedElements) === 0 &&
        refreshed.length === 0,
      "an unchanged sync must perform no geometry/style refresh",
    );
    const edge = cy.getElementById("ab");
    edge.addClass("range-preview").select();
    const next = calculationElements(graph).map((definition) =>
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
      syncCytoscapeElements(cy, calculationElements(graph)).changedElements,
    );
    graph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "a" ? { ...node, y: 30 } : node,
      ),
    };
    const moved = syncCytoscapeElements(cy, calculationElements(graph));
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
    const removed = syncCytoscapeElements(cy, calculationElements(graph));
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
    const loops = syncCytoscapeElements(cy, calculationElements(graph));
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
  const graph = canvasGraph();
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

finish();

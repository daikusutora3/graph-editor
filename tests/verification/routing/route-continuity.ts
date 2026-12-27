import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { createConfiguredSampleGraph } from "@/tests/fixtures/sample-graph-helper";
import type {
  GraphEdge,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import { layoutLine } from "@/features/graph-editor/layouts/layout-basic";
import { layoutTree } from "@/features/graph-editor/layouts/layout-traversal";
import {
  createEdgeRoutingCacheKey,
  computeEdgeRouting,
  type EdgeRoutes,
} from "@/features/graph-editor/core/layout/edge-routing";
import { createVerification } from "../assertions";
import {
  baseGraph,
  parallelGraph,
  routeMeta,
  routingSignature,
} from "../../fixtures/route-examples";
import { horizontalPair } from "@/tests/fixtures/editor-graph";

const { expect, finish } = createVerification("Route continuity");

const initialRoutes = computeEdgeRouting(baseGraph);

const mixedDirections = parallelGraph([
  { id: "ba", source: "b", target: "a" },
  ...baseGraph.edges,
]);
for (const directed of [true, false]) {
  const model = {
    ...mixedDirections,
    settings: { ...mixedDirections.settings, directed },
  };
  const ties = new Map(model.edges.map((edge) => [edge.id, routeMeta(0)]));
  for (const mode of ["quality", "simple", "parallel"] as const) {
    const routes = computeEdgeRouting(model, { mode, previousMeta: ties });
    expect(
      [...routes.keys()].join(",") === "ba,ab-1,ab-2" &&
        routes.get("ba")?.duplicate === !directed &&
        routes.get("ab-1")?.duplicate === true &&
        routes.get("ab-2")?.duplicate === true,
      `${mode} directed=${directed}: equal bends preserve input order and duplicates follow direction`,
    );
  }
}
const weighted = {
  ...baseGraph,
  settings: { ...baseGraph.settings, weighted: true, showNodeLabels: false },
};
expect(
  createEdgeRoutingCacheKey(weighted) ===
    createEdgeRoutingCacheKey({
      ...weighted,
      nodes: weighted.nodes.map((node) => ({
        ...node,
        label: "a very wide hidden node",
      })),
      edges: weighted.edges.map((edge) => ({
        ...edge,
        label: "1",
        weight: "hidden",
      })),
    }) &&
    createEdgeRoutingCacheKey(weighted) !==
      createEdgeRoutingCacheKey({
        ...weighted,
        edges: weighted.edges.map((edge) => ({ ...edge, weight: "5" })),
      }),
  "cache identity uses the displayed weight or label and ignores hidden text",
);

expect(
  routingSignature(initialRoutes) ===
    routingSignature(computeEdgeRouting(baseGraph)),
  "routing should be deterministic",
);

const decoratedGraph: GraphModel = {
  ...baseGraph,
  nodes: baseGraph.nodes.map((node) => ({
    ...node,
    label: `renamed-${node.label}`,
    color: "blue",
  })),
  edges: baseGraph.edges.map((edge) => ({
    ...edge,
    color: "green",
  })),
};
expect(
  routingSignature(
    computeEdgeRouting(decoratedGraph, { previousMeta: initialRoutes }),
  ) === routingSignature(initialRoutes),
  "unrelated labels and colors should not move existing routes",
);
expect(
  createEdgeRoutingCacheKey(baseGraph) !==
    createEdgeRoutingCacheKey({
      ...decoratedGraph,
      edges: decoratedGraph.edges.map((edge) => ({
        ...edge,
        label: "renamed edge",
      })),
    }),
  "routing cache identity should invalidate visible edge labels",
);

const dragStartGraph: GraphModel = {
  ...createEmptyGraphModel({ allowMultiEdges: true }),
  nodes: [
    ...horizontalPair(120),
    { id: "c", label: "C", order: 2, x: 240, y: 0 },
    { id: "d", label: "D", order: 3, x: 120, y: 96 },
  ],
  edges: [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" },
    { id: "ad", source: "a", target: "d" },
    { id: "dc", source: "d", target: "c" },
  ],
};
const dragStartRoutes = computeEdgeRouting(dragStartGraph);

for (const directed of [false, true]) {
  for (const labelKind of ["none", "weight", "label"] as const) {
    for (const reverseOrder of [false, true]) {
      const sample = createConfiguredSampleGraph(
        "tree",
        { nodes: 7 },
        {
          autoEdgeRouting: true,
          directed,
          weighted: labelKind === "weight",
        },
      );
      const sevenNodeTree = {
        ...sample,
        edges: (reverseOrder ? sample.edges.toReversed() : sample.edges).map(
          (edge) => (labelKind === "label" ? { ...edge, label: "1" } : edge),
        ),
      };
      const linePositions = layoutLine(sevenNodeTree);
      const lineTree = {
        ...sevenNodeTree,
        nodes: sevenNodeTree.nodes.map((node) => ({
          ...node,
          ...linePositions[node.id],
        })),
      };
      const treePositions = layoutTree(sevenNodeTree);
      const restoredTree = {
        ...sevenNodeTree,
        nodes: sevenNodeTree.nodes.map((node) => ({
          ...node,
          ...treePositions[node.id],
        })),
      };
      const freshTreeRoutes = computeEdgeRouting(restoredTree);
      let routes = computeEdgeRouting(sevenNodeTree);
      for (let cycle = 0; cycle < 3; cycle++) {
        const lineRoutes = computeEdgeRouting(lineTree, {
          previousMeta: routes,
        });
        expect(
          [...lineRoutes.values()].some((route) => route.bowPx !== 0),
          "line layout should still bend tree edges to avoid intervening nodes",
        );
        routes = computeEdgeRouting(restoredTree, { previousMeta: lineRoutes });
        const context = `${directed ? "directed" : "undirected"}, ${labelKind}, ${reverseOrder ? "reverse" : "original"} edge order, cycle ${cycle + 1}`;
        expect(
          [...routes.values()].every((route) =>
            route.controlPointDistancesPx.every((distance) => distance === 0),
          ),
          `returning from line to tree should clear unnecessary bends (${context})`,
        );
        expect(
          routingSignature(routes) === routingSignature(freshTreeRoutes),
          `restored tree routes should match a fresh tree (${context})`,
        );
      }
    }
  }
}
const dragEndGraph: GraphModel = {
  ...dragStartGraph,
  nodes: dragStartGraph.nodes.map((node) =>
    node.id === "b" ? { ...node, x: 120, y: -96 } : node,
  ),
};
const dragPreviewRoutes = computeEdgeRouting(dragEndGraph, {
  previousMeta: dragStartRoutes,
  rerouteEdgeIds: new Set(["ab", "bc"]),
});
const dragCommitRoutes = computeEdgeRouting(dragEndGraph, {
  previousMeta: dragStartRoutes,
});
expect(
  routingSignature(dragPreviewRoutes) === routingSignature(dragCommitRoutes),
  "node drag preview and committed routing should use the same baseline",
);

const threeParallel = parallelGraph([
  ...baseGraph.edges,
  { id: "ab-3", source: "a", target: "b" },
]);
const threeRoutes = computeEdgeRouting(threeParallel, {
  previousMeta: initialRoutes,
});
expect(
  relativeOrder(baseGraph.edges, initialRoutes) ===
    relativeOrder(baseGraph.edges, threeRoutes),
  "adding a third parallel edge should preserve the existing relative side order",
);

const remainingEdges = [threeParallel.edges[0]!, threeParallel.edges[2]!];
const remainingRoutes = computeEdgeRouting(parallelGraph(remainingEdges), {
  previousMeta: threeRoutes,
});
expect(
  relativeOrder(remainingEdges, threeRoutes) ===
    relativeOrder(remainingEdges, remainingRoutes),
  "deleting one parallel edge should preserve the remaining relative side order",
);

const hexagonWithChords: GraphModel = {
  ...createEmptyGraphModel({ allowMultiEdges: true }),
  nodes: [
    [0, -150],
    [130, -75],
    [130, 75],
    [0, 150],
    [-130, 75],
    [-130, -75],
  ].map(([x, y], order) => ({
    id: `n${order}`,
    label: String(order),
    order,
    x,
    y,
  })),
  edges: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 0],
    [0, 1],
    [1, 5],
    [0, 2],
    [1, 4],
    [2, 5],
    [3, 5],
  ].map(([source, target], index) => ({
    id: `e${index}`,
    source: `n${source}`,
    target: `n${target}`,
  })),
};
const hexagonRoutes = computeEdgeRouting(hexagonWithChords);
expect(
  hexagonRoutes.get("e7")?.bowPx === 0,
  "hexagon chord 1–5 should stay straight when bending does not remove a crossing or avoid a node",
);
expect(
  hexagonRoutes.get("e0")?.bowPx !== hexagonRoutes.get("e6")?.bowPx,
  "keeping an unobstructed hexagon chord straight must still separate its parallel boundary edges",
);
const previouslyBentHexagon = new Map(hexagonRoutes);
previouslyBentHexagon.set("e7", routeMeta(-128));
const straightenedHexagonRoutes = computeEdgeRouting(hexagonWithChords, {
  previousMeta: previouslyBentHexagon,
});
expect(
  straightenedHexagonRoutes.get("e7")?.bowPx === 0,
  "hexagon chord 1–5 should return to straight instead of retaining an unnecessary previous bend",
);
expect(
  straightenedHexagonRoutes.get("e0")?.bowPx !==
    straightenedHexagonRoutes.get("e6")?.bowPx,
  "straightening a hexagon chord must preserve distinct parallel routes",
);

function relativeOrder(edges: GraphEdge[], routes: EdgeRoutes) {
  return edges
    .toSorted((a, b) => canonicalBow(a, routes) - canonicalBow(b, routes))
    .map((edge) => edge.id)
    .join(",");
}

function canonicalBow(edge: GraphEdge, routes: EdgeRoutes) {
  const bowPx = routes.get(edge.id)?.bowPx ?? 0;
  return edge.source <= edge.target ? bowPx : -bowPx;
}

finish();

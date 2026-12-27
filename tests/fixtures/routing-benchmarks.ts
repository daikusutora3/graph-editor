import { indexedEdge, indexedNode } from "./indexed-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import {
  defaultEdgeRoutingMeta,
  type EdgeRoutingMeta,
} from "@/features/graph-editor/core/layout/edge-routing";

// Keep separate control-point arrays per edge so structuredClone measures the
// full routing payload, even though every edge starts with the same curve.
export function previousRoutingMeta(
  graph: GraphModel,
): Map<string, EdgeRoutingMeta> {
  return new Map(
    graph.edges.map(({ id }) => [
      id,
      {
        ...defaultEdgeRoutingMeta,
        controlPointDistancesPx: [24, -36],
        controlPointWeights: [0.33, 0.67],
      },
    ]),
  );
}

function routingNode(index: number, x: number, y: number) {
  const label = index % 5 === 0 ? "long vertex label" : String(index);
  return indexedNode(index, x, y, label);
}

export function routingFixture(
  nodeCount: number,
  edgeCount: number,
  {
    parallel = false,
    sparseColumns,
    labels = false,
  }: {
    parallel?: boolean;
    sparseColumns?: number;
    labels?: boolean;
  } = {},
): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, i) =>
      sparseColumns
        ? routingNode(
            i,
            (i % sparseColumns) * 250,
            Math.floor(i / sparseColumns) * 250,
          )
        : routingNode(i, ((i * 73) % 400) - 200, ((i * 137) % 280) - 140),
    ),
    edges: Array.from({ length: edgeCount }, (_, index) => {
      const source = parallel ? index % 20 : (index * 7) % nodeCount;
      const target = parallel ? source + 1 : (source + 1) % nodeCount;
      const edge = indexedEdge(index, source, target);
      if (labels) edge.label = `edge ${index}`;
      return edge;
    }),
  };
}

export function mixedRoutingGraph(
  nodeCount: number,
  edgeCount: number,
): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, i) =>
      i < 2
        ? routingNode(i, i * 440 - 220, 0)
        : routingNode(i, ((i * 73) % 600) - 300, ((i * 137) % 400) - 200),
    ),
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      ...indexedEdge(
        index,
        (index * 2) % nodeCount,
        (index * 2 + 1) % nodeCount,
      ),
      label: "edge label",
      ...(index === 0
        ? {}
        : { routing: { bowPx: index % 2 === 0 ? 128 : -128 } }),
    })),
  };
}

const columns = 25;

// Row-major, horizontal before vertical. Truncated fixtures rely on this order.
export function routingGridEdges() {
  const edges: GraphEdge[] = [];
  for (let index = 0; index < 500; index++) {
    const source = `n${index}`;
    if (index % columns < columns - 1)
      edges.push({ id: `h${index}`, source, target: `n${index + 1}` });
    if (index + columns < 500)
      edges.push({ id: `v${index}`, source, target: `n${index + columns}` });
  }
  return edges;
}

// Keep the second half far away to exercise routing's spatial filter.
export function routingGridNodes(count: number, longLabels = false) {
  return Array.from({ length: count }, (_, index) => {
    const distant = index >= count / 2;
    return indexedNode(
      index,
      (index % columns) * 120 + (distant ? 10000 : 0),
      Math.floor(index / columns) * 120,
      distant && longLabels ? "長いラベル".repeat(20) : String(index),
    );
  });
}

export function routingGrid(longLabels = false): GraphModel {
  return {
    ...createEmptyGraphModel({ allowMultiEdges: true, autoEdgeRouting: true }),
    nodes: routingGridNodes(1000, longLabels),
    edges: routingGridEdges().slice(0, 400),
  };
}

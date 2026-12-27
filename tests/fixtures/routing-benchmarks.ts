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
    nodes: Array.from({ length: nodeCount }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label: index % 5 === 0 ? "long vertex label" : String(index),
      x: sparseColumns
        ? (index % sparseColumns) * 250
        : ((index * 73) % 400) - 200,
      y: sparseColumns
        ? Math.floor(index / sparseColumns) * 250
        : ((index * 137) % 280) - 140,
    })),
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      id: `e${index}`,
      source: `n${parallel ? index % 20 : (index * 7) % nodeCount}`,
      target: `n${parallel ? (index % 20) + 1 : (index * 7 + 1) % nodeCount}`,
      ...(labels ? { label: `edge ${index}` } : {}),
    })),
  };
}

export function mixedRoutingGraph(
  nodeCount: number,
  edgeCount: number,
): GraphModel {
  return {
    ...createEmptyGraphModel({ autoEdgeRouting: true, allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label: index % 5 === 0 ? "long vertex label" : String(index),
      x: index < 2 ? index * 440 - 220 : ((index * 73) % 600) - 300,
      y: index < 2 ? 0 : ((index * 137) % 400) - 200,
    })),
    edges: Array.from({ length: edgeCount }, (_, index) => ({
      id: `e${index}`,
      source: `n${(index * 2) % nodeCount}`,
      target: `n${(index * 2 + 1) % nodeCount}`,
      label: "edge label",
      ...(index === 0
        ? {}
        : { routing: { bowPx: index % 2 === 0 ? 128 : -128 } }),
    })),
  };
}

// Row-major, horizontal before vertical. Truncated fixtures rely on this order.
export function routingGridEdges() {
  const edges: GraphEdge[] = [];
  const columns = 25;
  for (let index = 0; index < 500; index++) {
    const source = `n${index}`;
    if (index % columns < columns - 1)
      edges.push({ id: `h${index}`, source, target: `n${index + 1}` });
    if (index + columns < 500)
      edges.push({ id: `v${index}`, source, target: `n${index + columns}` });
  }
  return edges;
}

export function routingGrid(longLabels = false): GraphModel {
  return {
    ...createEmptyGraphModel({ allowMultiEdges: true, autoEdgeRouting: true }),
    nodes: Array.from({ length: 1000 }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label:
        longLabels && index >= 500 ? "長いラベル".repeat(20) : String(index),
      x: index < 500 ? (index % 25) * 120 : 10000 + (index % 25) * 120,
      y: Math.floor(index / 25) * 120,
    })),
    edges: routingGridEdges().slice(0, 400),
  };
}

import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";

// More edges than nodes repeat the cycle, creating parallel edges in order.
export function cycleEdges(
  nodeCount: number,
  edgeCount: number,
  label?: string,
): GraphEdge[] {
  return Array.from({ length: edgeCount }, (_, index) => ({
    id: `e${index}`,
    source: `n${index % nodeCount}`,
    target: `n${(index + 1) % nodeCount}`,
    ...(label === undefined ? {} : { label }),
  }));
}

// Advance the target by one more node on each pass through the sources.
// Starting at zero makes the first pass a set of self-loops.
export function offsetEdges(
  nodeCount: number,
  edgeCount: number,
  firstOffset = 1,
): GraphEdge[] {
  return Array.from({ length: edgeCount }, (_, index) => ({
    id: `e${index}`,
    source: `n${index % nodeCount}`,
    target: `n${(index + Math.floor(index / nodeCount) + firstOffset) % nodeCount}`,
  }));
}

type GridOptions = { spacing?: number; longLabels?: boolean };

export function gridNodes(
  count: number,
  { spacing = 90, longLabels = false }: GridOptions = {},
): GraphNode[] {
  const label = longLabels ? "長いラベル".repeat(20) : undefined;
  return Array.from({ length: count }, (_, order) => ({
    id: `n${order}`,
    order,
    label: label ?? String(order),
    x: (order % 32) * spacing,
    y: Math.floor(order / 32) * spacing,
  }));
}

export function gridCycleGraph(
  nodeCount: number,
  edgeCount: number,
  options?: GridOptions,
): GraphModel {
  return {
    ...createEmptyGraphModel({ allowMultiEdges: true, autoEdgeRouting: true }),
    nodes: gridNodes(nodeCount, options),
    edges: cycleEdges(nodeCount, edgeCount),
  };
}

export function gridLoopGraph(count: number, options: GridOptions): GraphModel {
  const nodes = gridNodes(count, options);
  return {
    ...createEmptyGraphModel({ allowSelfLoops: true }),
    nodes,
    edges: nodes.map(({ id }, index) => ({
      id: `e${index}`,
      source: id,
      target: id,
    })),
  };
}

export function lineCycleGraph(
  nodeCount: number,
  edgeCount: number,
  {
    spacing = 1,
    label,
    edgeLabel = label,
  }: { spacing?: number; label?: string; edgeLabel?: string } = {},
): GraphModel {
  return {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: Array.from({ length: nodeCount }, (_, order) => ({
      id: `n${order}`,
      order,
      label: label ?? String(order),
      x: order * spacing,
      y: 0,
    })),
    edges: cycleEdges(nodeCount, edgeCount, edgeLabel),
  };
}

// Some saved baselines use the document field order, others use the generated
// order. The sequence is part of the JSON text and its benchmark signature.
export function withDocumentNodeOrder(graph: GraphModel): GraphModel {
  return {
    ...graph,
    nodes: graph.nodes.map(({ id, label, order, ...rest }) => ({
      id,
      label,
      order,
      ...rest,
    })),
  };
}

export function* limitGraphs() {
  for (const [name, label] of [
    ["limits short labels", "node"],
    ["limits long labels", "長".repeat(256)],
  ] as const) {
    yield { name, graph: lineCycleGraph(1000, 5000, { spacing: 80, label }) };
  }
}

import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";

export function indexedNode(
  order: number,
  x: number,
  y: number,
  label = "",
): GraphNode {
  return { id: `n${order}`, order, label, x, y };
}

export function indexedEdge(
  index: number,
  source: number,
  target: number,
): GraphEdge {
  return { id: `e${index}`, source: `n${source}`, target: `n${target}` };
}

export function lineNodes(
  count: number,
  spacing = 1,
  label?: string,
): GraphNode[] {
  return Array.from({ length: count }, (_, order) =>
    indexedNode(order, order * spacing, 0, label ?? String(order)),
  );
}

// Explicit point lists use the saved document's field order.
export function nodesAt(points: readonly [number, number][]): GraphNode[] {
  return points.map(([x, y], order) => ({
    id: `n${order}`,
    label: String(order),
    order,
    x,
    y,
  }));
}

export function edgesBetween(pairs: readonly [number, number][]): GraphEdge[] {
  return pairs.map(([source, target], index) =>
    indexedEdge(index, source, target),
  );
}

export function coincidentGraph(count: number): GraphModel {
  return {
    ...createEmptyGraphModel(),
    nodes: nodesAt(Array.from({ length: count }, () => [0, 0])),
  };
}

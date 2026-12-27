import type { GraphEdge, GraphModel, GraphNode } from "./model";

export function getNodeByOrder(model: GraphModel): GraphNode[] {
  return [...model.nodes].sort((a, b) => a.order - b.order);
}

// An explicit label, including the empty string, takes precedence over weight.
export function edgeDisplayLabel(edge: GraphEdge, weighted: boolean) {
  return edge.label ?? (weighted ? (edge.weight ?? "1") : "");
}

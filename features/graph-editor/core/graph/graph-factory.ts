import type {
  GraphColor,
  GraphEdge,
  GraphModel,
  GraphNode,
  GraphSettings,
  NodeId,
} from "./model";

export const defaultGraphSettings: GraphSettings = {
  directed: false,
  weighted: false,
  indexBase: 0,
  allowSelfLoops: true,
  allowMultiEdges: true,
  autoEdgeRouting: true,
  snapToGrid: false,
  showNodeLabels: true,
  arrowScale: 1,
  weightKind: "number",
};

export function createEmptyGraphModel(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return {
    version: 1,
    nodes: [],
    edges: [],
    settings: { ...defaultGraphSettings, ...settings },
  };
}

// An insertion can reuse gaps in the stored order, independently of numeric labels.
export function createNodeOrderAllocator(nodes: readonly GraphNode[]) {
  const used = new Set(nodes.map((node) => node.order));
  let order = 0;
  return () => {
    while (used.has(order)) order++;
    return order++;
  };
}

export function createNodeLabelAllocator(model: GraphModel) {
  let used: Set<string> | undefined;
  let index: number = model.settings.indexBase;
  return (label?: string) => {
    used ??= new Set(model.nodes.map((node) => node.label));
    if (label !== undefined) {
      used.add(label);
      return label;
    }
    while (used.has(String(index))) index++;
    return String(index++);
  };
}

export function createNode(input: {
  id: NodeId;
  label?: string;
  order: number;
  x?: number;
  y?: number;
  color?: GraphColor;
}): GraphNode {
  const node: GraphNode = {
    id: input.id,
    label: input.label ?? String(input.order + 1),
    order: input.order,
    x: input.x ?? 0,
    y: input.y ?? 0,
  };
  if (input.color !== undefined && input.color !== "paper")
    node.color = input.color;
  return node;
}

export function createEdge(input: GraphEdge): GraphEdge {
  const { id, source, target, weight, label, color, routing } = input;
  const edge: GraphEdge = { id, source, target };
  if (weight !== undefined) edge.weight = weight;
  if (label !== undefined) edge.label = label;
  if (color !== undefined && color !== "paper") edge.color = color;
  if (routing !== undefined) edge.routing = routing;
  return edge;
}

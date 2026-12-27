import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";

// A at the origin, B on the x-axis. Every call owns both nodes.
export function horizontalPair(
  distance: number,
  [labelA, labelB]: [string, string] = ["A", "B"],
): [GraphNode, GraphNode] {
  return [
    { id: "a", label: labelA, order: 0, x: 0, y: 0 },
    { id: "b", label: labelB, order: 1, x: distance, y: 0 },
  ];
}

export function createEditorGraph(): GraphModel {
  return {
    ...createEmptyGraphModel({ directed: true }),
    nodes: horizontalPair(120),
    edges: [{ id: "ab", source: "a", target: "b" }],
  };
}

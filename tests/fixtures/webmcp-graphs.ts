import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";

export const baseGraph = {
  ...createEmptyGraphModel(),
  nodes: [
    { id: "a", label: "A", order: 0, x: 5, y: 10 },
    { id: "b", label: "B", order: 1, x: 90, y: 20 },
  ],
  edges: [{ id: "ab", source: "a", target: "b" }],
};

export const duplicateLabelsGraph = {
  ...baseGraph,
  nodes: baseGraph.nodes.map((node) => ({ ...node, label: "same" })),
};

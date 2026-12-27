import type {
  GraphColor,
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";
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

// Exercise ambiguous label lookup without changing either node's ID.
export function withDuplicateLabelA(graph: GraphModel): GraphModel {
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.id === "b" ? { ...node, label: "A" } : node,
    ),
  };
}

export function webMcpNodes({
  yStep = 0,
  colorC,
}: { yStep?: number; colorC?: GraphColor } = {}): GraphNode[] {
  return [
    { id: "a", label: "A", order: 0, x: 10, y: 20, color: "blue" },
    { id: "b", label: "B", order: 1, x: 110, y: 20 + yStep },
    {
      id: "c",
      label: "C",
      order: 2,
      x: 210,
      y: 20 + 2 * yStep,
      ...(colorC ? { color: colorC } : {}),
    },
  ];
}

export const weightedFilterGraph: GraphModel = {
  ...createEmptyGraphModel({
    directed: true,
    weighted: true,
    allowMultiEdges: true,
  }),
  nodes: [
    ...webMcpNodes({ colorC: "blue" }),
    { id: "d", label: "C", order: 3, x: 310, y: 20 },
  ],
  edges: [
    { id: "ab", source: "a", target: "b", weight: "9007199254740992" },
    { id: "bc", source: "b", target: "c", weight: "9007199254740993" },
    { id: "bd", source: "b", target: "d", weight: "unknown" },
  ],
};

export function largeWebMcpGraph(): GraphModel {
  return {
    ...createEmptyGraphModel({ weighted: true, indexBase: 1 }),
    nodes: Array.from({ length: 1_000 }, (_, index) => ({
      id: `n${index + 1}`,
      label: index === 999 ? "997" : String(index + 1),
      order: index,
      x: index * 100,
      y: index % 2 ? 100 : 0,
      ...(index === 20 ? { color: "blue" as const } : {}),
    })),
    edges: Array.from({ length: 5_000 }, (_, index) => ({
      id: `e${index + 1}`,
      source: `n${(index % 1_000) + 1}`,
      target: `n${((index + 1) % 1_000) + 1}`,
      weight: String(index % 7),
      ...(index === 123 ? { routing: { bowPx: 24 } } : {}),
    })),
  };
}

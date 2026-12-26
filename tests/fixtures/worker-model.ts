import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";

export const model: Omit<GraphModel, "nodes"> & {
  nodes: Array<GraphNode & { measuredWidth?: number; measuredHeight?: number }>;
} = {
  ...createEmptyGraphModel(),
  nodes: [
    {
      id: "a",
      label: "wide measured label",
      order: 0,
      x: 0,
      y: 0,
      measuredWidth: 240,
      measuredHeight: 72,
    },
    { id: "b", label: "B", order: 1, x: 24, y: 0 },
    { id: "c", label: "C", order: 2, x: 0, y: 24 },
  ],
  edges: [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" },
  ],
};

import { edgesBetween, lineNodes } from "./indexed-graph";
import { lineCycleGraph } from "./cycle-graphs";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";

export function directedTopology(
  count: number,
  edges: readonly [number, number][],
): GraphModel {
  return {
    ...createEmptyGraphModel({ directed: true }),
    nodes: lineNodes(count, 100),
    edges: edgesBetween(edges),
  };
}

// A path stops one edge short of closing the cycle.
export function layoutPath(count: number, label?: string) {
  return lineCycleGraph(count, Math.max(0, count - 1), { spacing: 20, label });
}

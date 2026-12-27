import { lineCycleGraph } from "./cycle-graphs";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";

export function directedTopology(
  count: number,
  edges: readonly [number, number][],
): GraphModel {
  return {
    ...createEmptyGraphModel({ directed: true }),
    nodes: Array.from({ length: count }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label: String(index),
      x: index * 100,
      y: 0,
    })),
    edges: edges.map(([source, target], index) => ({
      id: `e${index}`,
      source: `n${source}`,
      target: `n${target}`,
    })),
  };
}

// A path stops one edge short of closing the cycle.
export function layoutPath(count: number, label?: string) {
  return lineCycleGraph(count, Math.max(0, count - 1), { spacing: 20, label });
}

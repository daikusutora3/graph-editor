import cytoscape from "cytoscape";
import {
  graphModelToCytoscapeElements,
  type CytoscapeElementOptions,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import type { Core } from "cytoscape";

export function createCy(
  graph: GraphModel,
  options: CytoscapeElementOptions = {},
): Core {
  return cytoscape({
    elements: graphModelToCytoscapeElements(graph, options),
    headless: true,
    layout: { name: "preset", fit: false },
  });
}

export function graphFixture(): GraphModel {
  return {
    ...createEmptyGraphModel({
      directed: true,
      weighted: true,
    }),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0, color: "yellow" },
      { id: "b", label: "B", order: 1, x: 120, y: 0 },
    ],
    edges: [
      {
        id: "ab",
        source: "a",
        target: "b",
        weight: "7",
        color: "blue",
      },
    ],
  };
}

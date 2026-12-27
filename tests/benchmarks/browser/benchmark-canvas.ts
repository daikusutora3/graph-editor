import cytoscape, { type Core } from "cytoscape";
import { createGraphCanvasStylesheet } from "@/features/graph-editor/adapters/cytoscape/cytoscape-styles";
import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { readCanvasPalette } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-viewport";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";

export async function withBenchmarkCanvas<T>(
  graph: GraphModel,
  measure: (cy: Core) => Promise<T>,
) {
  const host = document.createElement("div");
  host.style.width = "1200px";
  host.style.height = "800px";
  document.body.append(host);
  try {
    const cy = cytoscape({
      container: host,
      elements: graphModelToCytoscapeElements(graph),
      style: createGraphCanvasStylesheet(readCanvasPalette()),
      layout: { name: "preset", fit: false },
    });
    try {
      return await measure(cy);
    } finally {
      cy.destroy();
    }
  } finally {
    host.remove();
  }
}

export function waitForCanvasPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

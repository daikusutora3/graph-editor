import type { Core, EdgeSingular } from "cytoscape";
import { isRenderedPoint } from "../adapters/cytoscape/cytoscape-coordinates";
import { decodeCytoscapeId } from "../adapters/cytoscape/cytoscape-ids";

import type { RangeSelectionFilter, RenderedPoint } from "../core/view/types";

export type RangeSelectionBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type RangeSelectionViewport = {
  zoom: number;
  pan: RenderedPoint;
};

const nodeBodyBounds = {
  includeNodes: true,
  includeEdges: false,
  includeLabels: false,
  includeOverlays: false,
  includeUnderlays: false,
};

export function emptyRangeSelectionPreview() {
  return { nodeIds: new Set<string>(), edgeIds: new Set<string>() };
}

export function readRangeSelectionPreview(
  cy: Pick<Core, "nodes" | "edges" | "zoom" | "pan">,
  box: RangeSelectionBox,
  filter: RangeSelectionFilter,
) {
  const preview = emptyRangeSelectionPreview();

  if (filter !== "edges")
    cy.nodes().forEach((node) => {
      if (boxContains(box, node.renderedBoundingBox(nodeBodyBounds)))
        preview.nodeIds.add(decodeCytoscapeId(node.id()));
    });

  if (filter !== "nodes") {
    const pan = cy.pan();
    const viewport = { zoom: cy.zoom(), pan: { x: pan.x, y: pan.y } };
    cy.edges().forEach((edge) => {
      if (edgeControlPathInBox(box, edge, viewport))
        preview.edgeIds.add(decodeCytoscapeId(edge.id()));
    });
  }

  return preview;
}

function boxContains(a: RangeSelectionBox, b: RangeSelectionBox) {
  return a.x1 <= b.x1 && a.y1 <= b.y1 && a.x2 >= b.x2 && a.y2 >= b.y2;
}

export function edgeControlPathInBox(
  box: RangeSelectionBox,
  edge: Pick<
    EdgeSingular,
    | "renderedSourceEndpoint"
    | "renderedTargetEndpoint"
    | "controlPoints"
    | "segmentPoints"
  >,
  viewport: RangeSelectionViewport = { zoom: 1, pan: { x: 0, y: 0 } },
) {
  const source = edge.renderedSourceEndpoint();
  if (isRenderedPoint(source) && !pointInBox(box, source)) return false;
  const target = edge.renderedTargetEndpoint();
  if (isRenderedPoint(target) && !pointInBox(box, target)) return false;

  for (const method of ["controlPoints", "segmentPoints"] as const) {
    for (const point of readRenderedEdgePoints(edge, method, viewport)) {
      if (isRenderedPoint(point) && !pointInBox(box, point)) return false;
    }
  }

  return true;
}

function readRenderedEdgePoints(
  edge: Pick<EdgeSingular, "controlPoints" | "segmentPoints">,
  method: "controlPoints" | "segmentPoints",
  viewport: RangeSelectionViewport,
) {
  try {
    const points = edge[method]();

    return Array.isArray(points)
      ? points.map((point) => ({
          x: point.x * viewport.zoom + viewport.pan.x,
          y: point.y * viewport.zoom + viewport.pan.y,
        }))
      : [];
  } catch {
    return [];
  }
}

function pointInBox(box: RangeSelectionBox, point: RenderedPoint) {
  return (
    point.x >= box.x1 &&
    point.x <= box.x2 &&
    point.y >= box.y1 &&
    point.y <= box.y2
  );
}

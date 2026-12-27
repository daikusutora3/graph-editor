import { normalizeEdgeRoutingOverride } from "../graph/edge-routing-overrides";
import type { EdgeId, GraphEdge, GraphModel } from "../graph/model";

import type { EdgeRoutingMeta } from "./edge-routing";

type AutomaticRoute = Pick<GraphEdge, "source" | "target"> & {
  meta: EdgeRoutingMeta;
};
type EdgeRoutingContinuitySnapshot = ReadonlyMap<EdgeId, AutomaticRoute>;

export const emptyEdgeRoutingContinuitySnapshot =
  (): EdgeRoutingContinuitySnapshot => new Map();

function matchingRoute(
  snapshot: EdgeRoutingContinuitySnapshot,
  edge: GraphEdge,
) {
  const previous = snapshot.get(edge.id);
  return previous?.source === edge.source && previous.target === edge.target
    ? previous
    : undefined;
}

export function readPreviousAutomaticRoutingMeta(
  graph: GraphModel,
  snapshot: EdgeRoutingContinuitySnapshot,
) {
  const previousMeta = new Map<EdgeId, EdgeRoutingMeta>();

  for (const edge of graph.edges) {
    const previous = matchingRoute(snapshot, edge);
    if (previous) previousMeta.set(edge.id, previous.meta);
  }

  return previousMeta;
}

export function updateAutomaticRoutingSnapshot(
  graph: GraphModel,
  previousSnapshot: EdgeRoutingContinuitySnapshot,
  renderedMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
): EdgeRoutingContinuitySnapshot {
  const snapshot = new Map<EdgeId, AutomaticRoute>();

  for (const edge of graph.edges) {
    // Undoing a bend needs the last automatic route for these exact endpoints.
    if (normalizeEdgeRoutingOverride(edge.routing)) {
      const previous = matchingRoute(previousSnapshot, edge);
      if (previous) snapshot.set(edge.id, previous);
      continue;
    }
    const meta = renderedMeta.get(edge.id);
    if (meta)
      snapshot.set(edge.id, { source: edge.source, target: edge.target, meta });
  }

  return snapshot;
}

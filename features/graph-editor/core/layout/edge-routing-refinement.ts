import { MAX_BOW_PX } from "../graph/edge-routing-overrides";
import {
  type ResolvedEdgeRoutingOptions,
  canonicalPreviousBow,
  type EdgeRoutingMeta,
  representativeBow,
  clampCurveDistances,
} from "./edge-routing-shared";
import { countCurveNodeCollisions as nodeCollisions } from "./edge-routing-collisions";
import { scoreCurveLabelOverlap } from "./edge-routing-scoring";
import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../graph/model";
import { offsetEdgeCurve, singleBowCurve } from "./edge-route-geometry";
import {
  parallelLabelSpacing,
  duplicateBowSpacing,
} from "./edge-routing-parallel";

export function* resolveGroupCollisions(
  groups: Iterable<GraphEdge[]>,
  model: GraphModel,
  nodesById: Map<NodeId, GraphNode>,
  resolvedOptions: ResolvedEdgeRoutingOptions,
  meta: Map<EdgeId, EdgeRoutingMeta>,
): Generator<void> {
  for (const edges of groups) {
    yield;

    let distinctBowSpacing: number | undefined;
    const pending = edges.some((edge) =>
      resolvedOptions.work.pending?.has(edge.id),
    );
    for (const edge of edges) {
      yield;
      const route = meta.get(edge.id);
      const source = nodesById.get(edge.source),
        target = nodesById.get(edge.target);
      if (!route || !source || !target || edge.source === edge.target) continue;
      if (pending) {
        meta.set(edge.id, { ...route, status: "pending" });
        continue;
      }
      if (resolvedOptions.retainedMeta?.has(edge.id)) continue;
      let finalRoute = route;
      let finalCollisions = nodeCollisions(
        route,
        edge,
        source,
        target,
        model.nodes,
        resolvedOptions.work,
      );
      if (!edge.routing && edges.length > 1 && finalCollisions > 0) {
        for (const offset of [24, -24, 48, -48, 96, -96, 180, -180]) {
          yield;
          const candidate = clampCurveDistances(
            offsetEdgeCurve(route, offset),
            -MAX_BOW_PX,
            MAX_BOW_PX,
          );
          const collisions = nodeCollisions(
            candidate,
            edge,
            source,
            target,
            model.nodes,
            resolvedOptions.work,
          );
          const candidateBow =
            (edge.source <= edge.target ? 1 : -1) *
            representativeBow(candidate);
          const distinct = edges.every(
            (other) =>
              other.id === edge.id ||
              Math.abs(canonicalPreviousBow(other, meta) - candidateBow) >=
                (distinctBowSpacing ??= duplicateBowSpacing(
                  edges.length,
                  parallelLabelSpacing(
                    edges,
                    nodesById,
                    resolvedOptions.duplicateBowPx,
                  ),
                )),
          );
          if (distinct && collisions < finalCollisions) {
            finalCollisions = collisions;
            finalRoute = {
              ...route,
              ...candidate,
              bowPx: representativeBow(candidate),
            };
          }
        }
      }
      meta.set(edge.id, {
        ...finalRoute,
        status: finalCollisions ? "unresolved" : "ready",
      });
    }
  }
}

export function* simplifyFinishedRoutes(
  groups: GraphEdge[][],
  model: GraphModel,
  nodesById: Map<NodeId, GraphNode>,
  options: ResolvedEdgeRoutingOptions,
  meta: Map<EdgeId, EdgeRoutingMeta>,
): Generator<void> {
  let changed = true;
  while (changed) {
    changed = false;
    for (const edges of groups) {
      yield;
      if (edges.length !== 1) continue;
      const edge = edges[0]!;
      const route = meta.get(edge.id);
      const source = nodesById.get(edge.source),
        target = nodesById.get(edge.target);
      if (
        !route ||
        !source ||
        !target ||
        edge.source === edge.target ||
        edge.routing?.bowPx !== undefined ||
        options.retainedMeta?.has(edge.id) ||
        route.controlPointDistancesPx.every((d) => d === 0)
      )
        continue;
      const straight = singleBowCurve(0);
      if (
        nodeCollisions(
          straight,
          edge,
          source,
          target,
          model.nodes,
          options.work,
        ) > 0
      )
        continue;
      const straightLabels = scoreCurveLabelOverlap(
        edge,
        model.edges,
        nodesById,
        straight,
        options,
        meta,
      );
      if (straightLabels !== 0) continue;
      meta.set(edge.id, { ...route, ...straight, bowPx: 0, status: "ready" });
      options.work.samples.clear();
      options.work.labelAnchors?.delete(edge.id);
      changed = true;
    }
  }
}

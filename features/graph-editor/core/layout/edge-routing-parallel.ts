import { MAX_BOW_PX } from "../graph/edge-routing-overrides";
import {
  type ResolvedEdgeRoutingOptions,
  canonicalPreviousBow,
  edgeHasVisibleLabel,
  edgeLabelSize,
  type EdgeRoutingMeta,
  representativeBow,
  clampCurveDistances,
  orientCanonicalCurve,
  canonicalRoutingEdge,
} from "./edge-routing-shared";
import {
  compareCurvePreference,
  scoreCurveNodeAndShape,
  scoreCurveLabelOverlap,
} from "./edge-routing-scoring";
import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../graph/model";
import { offsetEdgeCurve, singleBowCurve } from "./edge-route-geometry";

const MIN_DUPLICATE_BOW_SPACING_PX = 12;

export function parallelLabelSpacing(
  edges: GraphEdge[],
  nodesById: ReadonlyMap<NodeId, GraphNode>,
  requested: number,
) {
  const first = edges[0];
  if (!first || !edges.some(edgeHasVisibleLabel)) return requested;
  const source = nodesById.get(first.source),
    target = nodesById.get(first.target);
  if (!source || !target) return requested;
  const length = Math.hypot(target.x - source.x, target.y - source.y) || 1;
  const normalX = Math.abs((target.y - source.y) / length);
  const normalY = Math.abs((target.x - source.x) / length);
  let width = 0,
    height = 0;
  for (const edge of edges) {
    if (!edgeHasVisibleLabel(edge)) continue;
    const size = edgeLabelSize(edge);
    width = Math.max(width, size.width);
    height = Math.max(height, size.height);
  }
  return Math.max(
    requested,
    2 *
      Math.min(
        normalX ? (width + 2) / normalX : Infinity,
        normalY ? (height + 2) / normalY : Infinity,
      ),
  );
}

export function* separateAutomaticSiblingsFromManualRoutes(
  groups: Iterable<GraphEdge[]>,
  model: GraphModel,
  nodesById: Map<NodeId, GraphNode>,
  options: ResolvedEdgeRoutingOptions,
  meta: Map<EdgeId, EdgeRoutingMeta>,
): Generator<void> {
  for (const edges of groups) {
    yield;
    if (
      edges.length < 2 ||
      edges[0]?.source === edges[0]?.target ||
      !edges.some((edge) => edge.routing?.bowPx !== undefined)
    )
      continue;
    const minimumSpacing = duplicateBowSpacing(
      edges.length,
      MIN_DUPLICATE_BOW_SPACING_PX,
    );
    for (const edge of edges) {
      yield;
      if (
        edge.routing?.bowPx !== undefined ||
        options.retainedMeta?.has(edge.id)
      )
        continue;
      const route = meta.get(edge.id);
      const canonicalEdge = canonicalRoutingEdge(edge);
      const source = nodesById.get(canonicalEdge.source),
        target = nodesById.get(canonicalEdge.target);
      if (!route || !source || !target) continue;
      const current = orientCanonicalCurve(edge, route);
      const candidates = [
        current,
        ...options.candidateBowPx.map((bow) => singleBowCurve(bow)),
        ...options.candidateBowPx.map((offset) =>
          clampCurveDistances(
            offsetEdgeCurve(current, offset),
            -MAX_BOW_PX,
            MAX_BOW_PX,
          ),
        ),
      ];
      let best = current,
        bestScore = Infinity,
        bestCollisions = Infinity,
        bestLabels = Infinity;
      for (const candidate of candidates) {
        yield;
        const candidateBow = representativeBow(candidate);
        const distinct = edges.every((other) => {
          if (other.id === edge.id) return true;
          options.work.units += 1;
          return (
            Math.abs(canonicalPreviousBow(other, meta) - candidateBow) >=
            minimumSpacing
          );
        });
        if (!distinct) continue;
        const evaluation = options.avoidNodes
          ? scoreCurveNodeAndShape(
              candidate,
              source,
              target,
              canonicalEdge,
              model.nodes,
              options,
            )
          : {
              collisions: 0,
              score: Math.abs(candidateBow) * 0.03,
            };
        const labels = scoreCurveLabelOverlap(
          canonicalEdge,
          model.edges,
          nodesById,
          candidate,
          options,
          meta,
          true,
        );
        const score = evaluation.score + labels;
        if (
          evaluation.collisions < bestCollisions ||
          (evaluation.collisions === bestCollisions &&
            (score < bestScore ||
              (score === bestScore &&
                compareCurvePreference(candidate, best, options.variant) < 0)))
        ) {
          best = candidate;
          bestScore = score;
          bestCollisions = evaluation.collisions;
          bestLabels = labels;
        }
      }
      const oriented = orientCanonicalCurve(edge, best);
      meta.set(edge.id, {
        ...route,
        ...oriented,
        bowPx: representativeBow(oriented),
        status: bestCollisions > 0 || bestLabels > 0 ? "unresolved" : "ready",
      });
      options.work.samples.clear();
      options.work.labelAnchors?.delete(edge.id);
    }
  }
}

export function duplicateBowSpacing(
  edgeCount: number,
  requestedSpacing: number,
) {
  if (edgeCount <= 1) {
    return requestedSpacing;
  }

  const maximumUniqueSpacing = (MAX_BOW_PX * 2) / Math.max(1, edgeCount - 1);

  if (maximumUniqueSpacing < MIN_DUPLICATE_BOW_SPACING_PX) {
    return maximumUniqueSpacing;
  }

  return Math.max(
    MIN_DUPLICATE_BOW_SPACING_PX,
    Math.min(requestedSpacing, maximumUniqueSpacing),
  );
}

export function orderParallelEdges(
  edges: GraphEdge[],
  previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
  originalEdgeOrder: ReadonlyMap<EdgeId, number>,
) {
  return edges.toSorted((a, b) => {
    const previousBowDifference =
      canonicalPreviousBow(a, previousMeta) -
      canonicalPreviousBow(b, previousMeta);

    return (
      previousBowDifference ||
      (originalEdgeOrder.get(a.id) ?? 0) - (originalEdgeOrder.get(b.id) ?? 0)
    );
  });
}

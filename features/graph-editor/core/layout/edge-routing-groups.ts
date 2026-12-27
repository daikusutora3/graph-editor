import {
  MAX_BOW_PX,
  normalizeEdgeRoutingOverride,
} from "../graph/edge-routing-overrides";
import { edgePairKey } from "../graph/edge-constraints";
import {
  type ResolvedEdgeRoutingOptions,
  type EdgeRoutingMeta,
  representativeBow,
  clampCurveDistances,
  orientCanonicalCurve,
  canonicalRoutingEdge,
} from "./edge-routing-shared";
import { createLoopGroupRoutingTask } from "./edge-routing-loops";
import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../graph/model";
import {
  offsetEdgeCurve,
  singleBowCurve,
  type EdgeCurveGeometry,
} from "./edge-route-geometry";
import { chooseEdgeCurve } from "./edge-routing-curves";
import {
  parallelLabelSpacing,
  duplicateBowSpacing,
  orderParallelEdges,
} from "./edge-routing-parallel";

export function groupEdges(
  model: GraphModel,
  resolvedOptions: ResolvedEdgeRoutingOptions,
) {
  const routeGroups = new Map<string, GraphEdge[]>();
  const nodesById = new Map<NodeId, GraphNode>();
  for (const node of model.nodes) nodesById.set(node.id, node);

  for (const edge of model.edges) {
    const key = edgePairKey(edge.source, edge.target, false);
    const group = routeGroups.get(key);

    if (group) {
      group.push(edge);
    } else {
      routeGroups.set(key, [edge]);
    }
  }

  const chordLength = (edges: GraphEdge[]) => {
    const edge = edges[0];
    const source = edge && nodesById.get(edge.source),
      target = edge && nodesById.get(edge.target);
    return source && target
      ? Math.hypot(target.x - source.x, target.y - source.y)
      : 0;
  };
  const orderedGroups = resolvedOptions.avoidNodes
    ? Array.from(routeGroups, ([key, edges]) => ({
        key,
        edges,
        length: chordLength(edges),
      }))
        .sort(
          (a, b) =>
            b.length - a.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
        )
        .map(({ edges }) => edges)
    : [...routeGroups.values()];

  return {
    routeGroups,
    orderedGroups,
    nodesById,
  };
}

export function* retainUnchangedRoutes(
  groups: Iterable<GraphEdge[]>,
  resolvedOptions: ResolvedEdgeRoutingOptions,
) {
  const retainedMeta = new Map<EdgeId, EdgeRoutingMeta>();
  for (const edges of groups) {
    yield;
    if (
      !edges.every(
        (edge) =>
          !resolvedOptions.rerouteEdgeIds?.has(edge.id) &&
          resolvedOptions.previousMeta.has(edge.id),
      )
    ) {
      continue;
    }
    for (const edge of edges) {
      const previous = resolvedOptions.previousMeta.get(edge.id);
      if (previous) retainedMeta.set(edge.id, previous);
    }
  }

  return retainedMeta;
}

export function* routeEdgeGroups(
  model: GraphModel,
  groups: ReturnType<typeof groupEdges>,
  resolvedOptions: ResolvedEdgeRoutingOptions,
  meta: Map<EdgeId, EdgeRoutingMeta>,
  skipManualReconciliation: boolean,
): Generator<void> {
  const { orderedGroups, nodesById } = groups;
  function setCurve(
    edge: GraphEdge,
    curve: EdgeCurveGeometry,
    duplicate: boolean,
  ) {
    meta.set(
      edge.id,
      applyRoutingOverride(edge, {
        ...curve,
        bowPx: representativeBow(curve),
        duplicate,
        loopDirectionDeg: resolvedOptions.loopDirectionDeg,
        loopSweepDeg: resolvedOptions.loopSweepDeg,
      }),
    );
  }
  for (const edges of orderedGroups) {
    yield;
    if (
      resolvedOptions.retainedMeta &&
      edges.every((edge) => resolvedOptions.retainedMeta?.has(edge.id))
    ) {
      for (const edge of edges) {
        const previous = resolvedOptions.retainedMeta.get(edge.id);

        if (previous) {
          meta.set(edge.id, previous);
        }
      }
      continue;
    }

    const firstGroupEdge = edges[0];
    if (!firstGroupEdge) continue;
    if (firstGroupEdge.source === firstGroupEdge.target) {
      const source = nodesById.get(firstGroupEdge.source);
      const placements = source
        ? yield* createLoopGroupRoutingTask(
            source,
            model.nodes,
            edges,
            { ...resolvedOptions, nodeClearancePx: 42 },
            skipManualReconciliation,
          )
        : new Map();
      for (const edge of edges) {
        yield;
        const placement = placements.get(edge.id);
        meta.set(
          edge.id,
          applyRoutingOverride(edge, {
            bowPx: 0,
            controlPointDistancesPx: [0],
            controlPointWeights: [0.5],
            duplicate: edges.length > 1,
            loopDirectionDeg: resolvedOptions.loopDirectionDeg,
            loopSweepDeg: resolvedOptions.loopSweepDeg,
            ...placement,
          }),
        );
      }
      continue;
    }

    if (resolvedOptions.separateParallelEdges && edges.length === 1) {
      const curve = yield* chooseEdgeCurve(
        canonicalRoutingEdge(firstGroupEdge),
        model.edges,
        model.nodes,
        nodesById,
        resolvedOptions,
        meta,
      );
      setCurve(
        firstGroupEdge,
        orientCanonicalCurve(firstGroupEdge, curve),
        false,
      );
      continue;
    }
    const orderedEdges = orderParallelEdges(
      edges,
      resolvedOptions.previousMeta,
    );
    const isDuplicate = duplicateTest(edges, model.settings.directed);
    const center = (orderedEdges.length - 1) / 2;
    const duplicateBowPx = duplicateBowSpacing(
      orderedEdges.length,
      parallelLabelSpacing(
        orderedEdges,
        nodesById,
        resolvedOptions.duplicateBowPx,
      ),
    );

    let groupCurve = singleBowCurve(0);
    if (resolvedOptions.separateParallelEdges) {
      const maxDuplicateBow = center * duplicateBowPx;

      const firstEdge =
        orderedEdges.find((edge) => edge.routing?.bowPx === undefined) ??
        firstGroupEdge;
      const canonicalEdge = canonicalRoutingEdge(firstEdge);
      const canonicalOptions = {
        ...resolvedOptions,

        nodeClearancePx: resolvedOptions.nodeClearancePx + maxDuplicateBow / 2,
      };
      groupCurve = clampCurveDistances(
        yield* chooseEdgeCurve(
          canonicalEdge,
          model.edges,
          model.nodes,
          nodesById,
          canonicalOptions,
          meta,
        ),
        -MAX_BOW_PX + maxDuplicateBow,
        MAX_BOW_PX - maxDuplicateBow,
      );
    }
    for (const [index, edge] of orderedEdges.entries()) {
      const canonicalCurve = offsetEdgeCurve(
        groupCurve,
        (index - center) * duplicateBowPx,
      );
      const curve = orientCanonicalCurve(edge, canonicalCurve);

      setCurve(edge, curve, isDuplicate(edge));
    }
  }
}
function applyRoutingOverride(
  edge: GraphEdge,
  meta: EdgeRoutingMeta,
): EdgeRoutingMeta {
  const routing = normalizeEdgeRoutingOverride(edge.routing);

  if (!routing) {
    return meta;
  }

  if (edge.source === edge.target) {
    return {
      ...meta,
      loopDirectionDeg: routing.loopDirectionDeg ?? meta.loopDirectionDeg,
      loopSweepDeg: routing.loopSweepDeg ?? meta.loopSweepDeg,
    };
  }

  if (routing.bowPx != null) {
    return {
      ...meta,
      ...singleBowCurve(routing.bowPx, routing.bowT ?? 0.5),
      bowPx: routing.bowPx,
    };
  }

  return {
    ...meta,
  };
}

// A group already shares one unordered pair. Only directed graphs need to
// distinguish parallel edges from a single edge in the opposite direction.
function duplicateTest(edges: GraphEdge[], directed: boolean) {
  if (!directed || edges.length < 2) return () => edges.length > 1;
  const source = edges[0]!.source;
  let forward = 0;
  for (const edge of edges) if (edge.source === source) forward++;
  const reverse = edges.length - forward;
  return (edge: GraphEdge) => (edge.source === source ? forward : reverse) > 1;
}

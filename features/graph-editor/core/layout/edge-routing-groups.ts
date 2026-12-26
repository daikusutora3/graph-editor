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
import type { EdgeId, GraphEdge, GraphModel } from "../graph/model";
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
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));

  for (const edge of model.edges) {
    const key = edgePairKey(edge.source, edge.target, false);
    const group = routeGroups.get(key);

    if (group) {
      group.push(edge);
    } else {
      routeGroups.set(key, [edge]);
    }
  }

  const duplicateKeys = getDuplicateKeys(model);

  const originalEdgeOrder = new Map(
    model.edges.map((edge, index) => [edge.id, index]),
  );

  const chordLength = (edges: GraphEdge[]) => {
    const edge = edges[0];
    const source = edge && nodesById.get(edge.source),
      target = edge && nodesById.get(edge.target);
    return source && target
      ? Math.hypot(target.x - source.x, target.y - source.y)
      : 0;
  };
  const orderedGroups = resolvedOptions.avoidNodes
    ? [...routeGroups]
        .toSorted(
          ([a, aEdges], [b, bEdges]) =>
            chordLength(bEdges) - chordLength(aEdges) ||
            (a < b ? -1 : a > b ? 1 : 0),
        )
        .map(([, edges]) => edges)
    : [...routeGroups.values()];

  return {
    routeGroups,
    orderedGroups,
    nodesById,
    duplicateKeys,
    originalEdgeOrder,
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
  const { orderedGroups, nodesById, duplicateKeys, originalEdgeOrder } = groups;
  function setCurve(edge: GraphEdge, curve: EdgeCurveGeometry) {
    meta.set(
      edge.id,
      applyRoutingOverride(edge, {
        ...curve,
        bowPx: representativeBow(curve),
        duplicate: duplicateKeys.has(duplicateEdgeKey(model, edge)),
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

    if (edges.every((edge) => edge.source === edge.target)) {
      const source = nodesById.get(edges[0]?.source ?? "");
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
            duplicate: duplicateKeys.has(duplicateEdgeKey(model, edge)),
            loopDirectionDeg: resolvedOptions.loopDirectionDeg,
            loopSweepDeg: resolvedOptions.loopSweepDeg,
            ...placement,
          }),
        );
      }
      continue;
    }

    const firstGroupEdge = edges[0];
    if (!firstGroupEdge) continue;
    if (resolvedOptions.separateParallelEdges && edges.length === 1) {
      const curve = yield* chooseEdgeCurve(
        canonicalRoutingEdge(firstGroupEdge),
        model.edges,
        model.nodes,
        nodesById,
        resolvedOptions,
        meta,
      );
      setCurve(firstGroupEdge, orientCanonicalCurve(firstGroupEdge, curve));
      continue;
    }
    const orderedEdges = orderParallelEdges(
      edges,
      resolvedOptions.previousMeta,
      originalEdgeOrder,
    );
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

      setCurve(edge, curve);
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

function getDuplicateKeys(model: GraphModel) {
  const edgeCounts = new Map<string, number>();
  const duplicateKeys = new Set<string>();

  for (const edge of model.edges) {
    const key = duplicateEdgeKey(model, edge);
    const count = (edgeCounts.get(key) ?? 0) + 1;
    edgeCounts.set(key, count);

    if (count === 2) {
      duplicateKeys.add(key);
    }
  }

  return duplicateKeys;
}

function duplicateEdgeKey(model: GraphModel, edge: GraphEdge) {
  return edgePairKey(edge.source, edge.target, model.settings.directed);
}

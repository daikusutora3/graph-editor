import {
  type ResolvedEdgeRoutingOptions,
  type EdgeRoutingMeta,
  type EdgeRoutingMode,
  type EdgeRoutingOptions,
  EDGE_PAIR_SCORING_WORK_LIMIT,
} from "./edge-routing-shared";
import type { GraphModel } from "../graph/model";
import { edgeDisplayLabel } from "../graph/selectors";
import { nodeGeometryWidth, nodeGeometryHeight } from "../graph/node-size";

const LOOP_DIRECTION_DEG = -45;
const LOOP_DIRECTION_STEP_DEG = 42;
const LOOP_SWEEP_DEG = 70;
const LOOP_SWEEP_STEP_DEG = 16;
const MAX_LOOP_SWEEP_DEG = 120;

const NODE_AVOIDANCE_WORK_LIMIT = 400_000;

export const defaultEdgeRoutingMeta: EdgeRoutingMeta = {
  bowPx: 0,
  controlPointDistancesPx: [0],
  controlPointWeights: [0.5],
  duplicate: false,
  loopDirectionDeg: LOOP_DIRECTION_DEG,
  loopSweepDeg: LOOP_SWEEP_DEG,
};

const defaultEdgeRoutingOptions: ResolvedEdgeRoutingOptions = {
  variant: 0,
  avoidNodes: true,
  work: { units: 0, samples: new Map(), pending: new Set() },
  previousMeta: new Map(),
  rerouteEdgeIds: null,
  separateParallelEdges: true,
  nodeClearancePx: 30,
  duplicateBowPx: 36,
  loopDirectionDeg: LOOP_DIRECTION_DEG,
  loopDirectionStepDeg: LOOP_DIRECTION_STEP_DEG,
  loopSweepDeg: LOOP_SWEEP_DEG,
  loopSweepStepDeg: LOOP_SWEEP_STEP_DEG,
  maxLoopSweepDeg: MAX_LOOP_SWEEP_DEG,
  candidateBowPx: [
    0, 16, -16, 32, -32, 64, -64, 96, -96, 128, -128, 160, -160, 180, -180,
  ],
};

export function resolveRoutingMode(
  model: GraphModel,
  requestedMode: EdgeRoutingMode,
): EdgeRoutingMode {
  if (requestedMode === "simple") {
    return "simple";
  }

  const nodeAvoidanceAffordable =
    model.nodes.length > 0 &&
    model.edges.length > 0 &&
    model.nodes.length * model.edges.length <= NODE_AVOIDANCE_WORK_LIMIT;
  const edgeScoringAffordable =
    model.edges.length * model.edges.length <= EDGE_PAIR_SCORING_WORK_LIMIT;

  return nodeAvoidanceAffordable && edgeScoringAffordable
    ? "quality"
    : "simple";
}

export function resolveEdgeRoutingOptions(
  model: GraphModel,
  options: EdgeRoutingOptions,
): ResolvedEdgeRoutingOptions {
  const requestedMode = options.mode ?? "quality";
  const mode =
    requestedMode === "parallel"
      ? "parallel"
      : resolveRoutingMode(model, requestedMode);

  return {
    ...defaultEdgeRoutingOptions,
    avoidNodes: mode === "quality",
    work: { units: 0, samples: new Map(), pending: new Set() },
    previousMeta:
      options.previousMeta ?? defaultEdgeRoutingOptions.previousMeta,
    rerouteEdgeIds:
      options.rerouteEdgeIds ?? defaultEdgeRoutingOptions.rerouteEdgeIds,
    separateParallelEdges: options.mode !== "simple",
  };
}

// The editor replaces its edge array on edits. A node move can keep this
// part of the key, including the loop check that determines node geometry.
export function createRoutingEdgeKey(
  edges: GraphModel["edges"],
  weighted: boolean,
) {
  let hasLoops = false;
  const signature = JSON.stringify(
    edges.map((edge) => {
      const { id, source, target, routing } = edge;
      if (source === target) hasLoops = true;
      const label = edgeDisplayLabel(edge, weighted);
      if (routing) {
        const { bowPx, bowT, loopDirectionDeg, loopSweepDeg } = routing;
        if (
          bowPx != null ||
          bowT != null ||
          loopDirectionDeg != null ||
          loopSweepDeg != null
        )
          return [
            id,
            source,
            target,
            label,
            bowPx,
            bowT,
            loopDirectionDeg,
            loopSweepDeg,
          ];
      }
      return [id, source, target, label];
    }),
  );
  return { edges, weighted, hasLoops, signature };
}

export function createEdgeRoutingCacheKey(
  model: GraphModel,
  options: EdgeRoutingOptions = {},
  cachedEdges?: ReturnType<typeof createRoutingEdgeKey>,
) {
  const resolvedOptions = resolveEdgeRoutingOptions(model, options);
  const optionSignature = [
    model.settings.directed,
    resolvedOptions.variant,
    resolvedOptions.avoidNodes,
    resolvedOptions.separateParallelEdges,
    resolvedOptions.nodeClearancePx,
    resolvedOptions.duplicateBowPx,
    resolvedOptions.loopDirectionDeg,
    resolvedOptions.loopDirectionStepDeg,
    resolvedOptions.loopSweepDeg,
    resolvedOptions.loopSweepStepDeg,
    resolvedOptions.maxLoopSweepDeg,
    resolvedOptions.candidateBowPx.join(","),
  ].join(":");

  const edgeKey =
    cachedEdges?.edges === model.edges &&
    cachedEdges.weighted === model.settings.weighted
      ? cachedEdges
      : createRoutingEdgeKey(model.edges, model.settings.weighted);
  const usesNodeWidth = resolvedOptions.avoidNodes || edgeKey.hasLoops;

  // Read the same display values as routingDisplayModel without copying the graph.
  const width = model.settings.showNodeLabels
    ? nodeGeometryWidth
    : nodeGeometryHeight;
  const nodeSignature = JSON.stringify(
    model.nodes.map((node) =>
      usesNodeWidth
        ? [node.id, node.x, node.y, width(node), nodeGeometryHeight(node)]
        : [node.id, node.x, node.y],
    ),
  );
  return `${optionSignature}:${nodeSignature}:${edgeKey.signature}`;
}

export function routingDisplayModel(model: GraphModel): GraphModel {
  return {
    ...model,
    nodes: model.settings.showNodeLabels
      ? model.nodes
      : model.nodes.map((node) => ({
          ...node,
          label: "",
          measuredWidth: nodeGeometryHeight(node),
        })),
    edges: model.edges.map((edge) => ({
      ...edge,
      label: edgeDisplayLabel(edge, model.settings.weighted),
      weight: undefined,
    })),
  };
}

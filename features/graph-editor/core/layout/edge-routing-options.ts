import {
  type ResolvedEdgeRoutingOptions,
  type EdgeRoutingMeta,
  type EdgeRoutingMode,
  type EdgeRoutingOptions,
  EDGE_PAIR_SCORING_WORK_LIMIT,
} from "./edge-routing-shared";
import type { GraphEdge, GraphModel } from "../graph/model";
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

export function createEdgeRoutingCacheKey(
  model: GraphModel,
  options: EdgeRoutingOptions = {},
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

  const usesNodeWidth =
    resolvedOptions.avoidNodes ||
    model.edges.some((edge) => edge.source === edge.target);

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
  const edgeSignature = model.edges
    .map(
      (edge) =>
        `${JSON.stringify([edge.id, edge.source, edge.target, routingLabel(edge, model.settings.weighted), null])}:${edge.routing?.bowPx ?? ""}:${edge.routing?.bowT ?? ""}:${
          edge.routing?.loopDirectionDeg ?? ""
        }:${edge.routing?.loopSweepDeg ?? ""}`,
    )
    .join("|");

  return `${optionSignature}:${nodeSignature}:${edgeSignature}`;
}

function routingLabel(edge: GraphEdge, weighted: boolean) {
  return edge.label ?? (weighted ? (edge.weight ?? "1") : "");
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
      label: routingLabel(edge, model.settings.weighted),
      weight: undefined,
    })),
  };
}

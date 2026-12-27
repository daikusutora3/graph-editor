import { runTask } from "@/features/graph-editor/compute/run-in-slices";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphNode,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import {
  createEdgeRoutingTask,
  type EdgeRoutingMeta,
  type EdgeRoutes,
} from "@/features/graph-editor/core/layout/edge-routing";
import type { ResolvedEdgeRoutingOptions } from "@/features/graph-editor/core/layout/edge-routing-shared";
import { horizontalPair } from "./editor-graph";

export const baseGraph = parallelGraph([
  { id: "ab-1", source: "a", target: "b" },
  { id: "ab-2", source: "a", target: "b" },
]);

export const obstructedGraph: GraphModel = {
  ...createEmptyGraphModel(),
  edges: [{ id: "ab", source: "a", target: "b" }],
  nodes: [
    ...horizontalPair(240),
    { id: "obstacle-0", label: "O0", order: 2, x: 120, y: 0 },
    { id: "obstacle-1", label: "O1", order: 3, x: 120, y: 45 },
    { id: "obstacle-2", label: "O2", order: 4, x: 120, y: 90 },
  ],
};

// Keep the full map order and all route metadata for backend comparisons.
export function qualityRouteSignature(graph: GraphModel) {
  const routes = runTask(createEdgeRoutingTask(graph, { mode: "quality" }));
  return JSON.stringify([...routes]);
}

export function loopObstacles(
  source: GraphNode,
  count: number,
  idPrefix: string,
): GraphNode[] {
  return Array.from({ length: count }, (_, index) => ({
    id: idPrefix + index,
    order: index,
    label: "1",
    x: source.x + Math.cos(index * 0.37) * 51,
    y: source.y + Math.sin(index * 0.37) * 51,
  }));
}

export function canonicalSignature(routes: EdgeRoutes) {
  return JSON.stringify(
    [...routes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

export function parallelGraph(edges: GraphEdge[]): GraphModel {
  return {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: horizontalPair(240),
    edges,
  };
}

export function routeMeta(bowPx: number): EdgeRoutingMeta {
  return {
    bowPx,
    controlPointDistancesPx: [bowPx],
    controlPointWeights: [0.5],
    duplicate: false,
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
  };
}

export function routingSignature(routes: EdgeRoutes) {
  return JSON.stringify(
    [...routes].map(([id, route]) => [
      id,
      route.bowPx,
      route.controlPointDistancesPx,
      route.controlPointWeights,
      route.loopDirectionDeg,
      route.loopSweepDeg,
    ]),
  );
}

export function routingOptions(
  overrides: Partial<ResolvedEdgeRoutingOptions> = {},
): ResolvedEdgeRoutingOptions {
  return {
    avoidNodes: true,
    work: {
      units: 0,
      samples: new Map(),
      labelAnchors: new Map(),
      labelSizes: new Map(),
    },
    candidateBowPx: [0, 16, -16, 64, -64, 180, -180],
    duplicateBowPx: 36,
    loopDirectionDeg: -45,
    loopDirectionStepDeg: 42,
    loopSweepDeg: 70,
    loopSweepStepDeg: 16,
    maxLoopSweepDeg: 120,
    nodeClearancePx: 30,
    previousMeta: new Map(),
    rerouteEdgeIds: null,
    separateParallelEdges: true,
    variant: 0,
    ...overrides,
  };
}

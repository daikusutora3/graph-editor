import { defaultGraphSettings } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import type {
  createEdgeRoutingTask,
  EdgeRoutingMeta,
} from "@/features/graph-editor/core/layout/edge-routing";
import type { ResolvedEdgeRoutingOptions } from "@/features/graph-editor/core/layout/edge-routing-shared";

export const baseGraph = graphFixture([
  { id: "ab-1", source: "a", target: "b" },
  { id: "ab-2", source: "a", target: "b" },
]);

export const obstructedGraph: GraphModel = {
  ...graphFixture([{ id: "ab", source: "a", target: "b" }]),
  nodes: [
    { id: "a", label: "A", order: 0, x: 0, y: 0 },
    { id: "b", label: "B", order: 1, x: 240, y: 0 },
    { id: "obstacle-0", label: "O0", order: 2, x: 120, y: 0 },
    { id: "obstacle-1", label: "O1", order: 3, x: 120, y: 45 },
    { id: "obstacle-2", label: "O2", order: 4, x: 120, y: 90 },
  ],
};

export function finishTask(task: ReturnType<typeof createEdgeRoutingTask>) {
  let step = task.next();
  let steps = 0;
  while (!step.done && steps++ < 100_000) step = task.next();
  if (!step.done) throw new Error("Routing task did not finish");
  return step.value;
}
export function canonicalSignature(
  routes: ReadonlyMap<string, EdgeRoutingMeta>,
) {
  return JSON.stringify(
    [...routes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

export function graphFixture(edges: GraphEdge[]): GraphModel {
  return {
    version: 1,
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 240, y: 0 },
    ],
    edges,
    settings: { ...defaultGraphSettings, allowMultiEdges: true },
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

export function routingSignature(routes: ReadonlyMap<string, EdgeRoutingMeta>) {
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

import type {
  RoutingWork,
  EdgeRoutingMeta,
  EdgeRoutingOptions,
} from "./edge-routing-shared";
import type { EdgeId, GraphModel } from "../graph/model";
import { runTask } from "../../compute/run-in-slices";
import { nodeGeometryWidth, nodeGeometryHeight } from "../graph/node-size";
import {
  resolveEdgeRoutingOptions,
  createEdgeRoutingCacheKey,
  routingDisplayModel,
} from "./edge-routing-options";
import {
  separateAutomaticSiblingsFromManualRoutes,
  orderParallelEdges,
} from "./edge-routing-parallel";
import {
  resolveGroupCollisions,
  simplifyFinishedRoutes,
} from "./edge-routing-refinement";
import {
  groupEdges,
  retainUnchangedRoutes,
  routeEdgeGroups,
} from "./edge-routing-groups";

export {
  defaultEdgeRoutingMeta,
  resolveRoutingMode,
  createEdgeRoutingCacheKey,
} from "./edge-routing-options";
export {
  EDGE_PAIR_SCORING_WORK_LIMIT,
  representativeBow,
  type EdgeRoutingMeta,
  type EdgeRoutingMode,
  type EdgeRoutingOptions,
} from "./edge-routing-shared";
export { projectedEdgeObstacles } from "./edge-routing-curves";

const ROUTING_WORK_BUDGET = 25_000;

type EdgeRoutingTask = Generator<void, Map<EdgeId, EdgeRoutingMeta>>;
type EdgeRoutingTaskState = {
  task: EdgeRoutingTask;
  work: RoutingWork;
  meta: Map<EdgeId, EdgeRoutingMeta>;
  retainedMeta?: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  result?: Map<EdgeId, EdgeRoutingMeta>;
  cacheKey: string;
  options: EdgeRoutingOptions;

  skipManualReconciliation?: boolean;
};
const routingTaskStates = new WeakMap<EdgeRoutingTask, EdgeRoutingTaskState>();
const routingContinuations = new WeakMap<
  ReadonlyMap<EdgeId, EdgeRoutingMeta>,
  { state: EdgeRoutingTaskState; pending: ReadonlySet<EdgeId> }
>();

function resumableState(model: GraphModel, options: EdgeRoutingOptions) {
  const continuation =
    options.previousMeta && routingContinuations.get(options.previousMeta);
  if (
    !continuation ||
    !options.rerouteEdgeIds ||
    continuation.state.cacheKey !== createEdgeRoutingCacheKey(model, options) ||
    options.rerouteEdgeIds.size !== continuation.pending.size ||
    [...options.rerouteEdgeIds].some((id) => !continuation.pending.has(id))
  )
    return undefined;
  return continuation.state;
}

export function computeEdgeRouting(
  model: GraphModel,
  options: EdgeRoutingOptions = {},
): Map<EdgeId, EdgeRoutingMeta> {
  const resumed = resumableState(model, options);
  if (resumed?.result) return resumed.result;
  const task = resumed?.task ?? createEdgeRoutingTask(model, options);
  const state = routingTaskStates.get(task)!;
  const yieldAt = state.work.units + ROUTING_WORK_BUDGET;
  state.work.yieldAt = yieldAt;
  let step = task.next();
  while (!step.done && state.work.units < yieldAt) step = task.next();
  state.work.yieldAt = undefined;
  if (step.done) return step.value;

  const fallback = createParallelRoutingDraft(
    model,
    state.options.previousMeta,
  );
  const draft = new Map<EdgeId, EdgeRoutingMeta>();
  const pending = new Set<EdgeId>();
  for (const [id, fallbackRoute] of fallback) {
    const route = state.meta.get(id) ?? fallbackRoute;
    if (state.retainedMeta?.has(id)) {
      draft.set(id, state.retainedMeta.get(id)!);
    } else {
      draft.set(id, { ...route, status: "pending" });
      pending.add(id);
    }
  }
  state.cacheKey ||= createEdgeRoutingCacheKey(model, options);
  routingContinuations.set(draft, { state, pending });
  return draft;
}

function createParallelRoutingDraft(
  model: GraphModel,
  previousMeta: EdgeRoutingOptions["previousMeta"],
) {
  const task = createEdgeRoutingTask(model, { mode: "parallel", previousMeta });
  routingTaskStates.get(task)!.skipManualReconciliation = true;
  return runTask(task);
}

export function createEdgeRoutingTask(
  model: GraphModel,
  options: EdgeRoutingOptions = {},
): EdgeRoutingTask {
  const resumed = resumableState(model, options);
  if (resumed?.result)
    return (function* () {
      yield;
      return resumed.result!;
    })();
  if (resumed) return resumed.task;
  const state = {
    work: {
      units: 0,
      samples: new Map(),
      pending: new Set(),
      labelAnchors: new Map(),
      labelSizes: new Map(),
      stableLabels: true,
    },
    meta: new Map(),
    cacheKey: "",
    options,
  } as EdgeRoutingTaskState;
  const task = routingTask(model, options, state);
  state.task = task;
  routingTaskStates.set(task, state);
  return task;
}

function* routingTask(
  model: GraphModel,
  options: EdgeRoutingOptions,
  state: EdgeRoutingTaskState,
): EdgeRoutingTask {
  model = routingDisplayModel(model);
  const resolvedOptions = resolveEdgeRoutingOptions(model, options);
  resolvedOptions.work = state.work;
  if (resolvedOptions.avoidNodes) {
    model = {
      ...model,
      nodes: model.nodes.map((node) => ({
        ...node,
        measuredWidth: nodeGeometryWidth(node),
        measuredHeight: nodeGeometryHeight(node),
      })),
    };
    state.work.stableNodes = true;
  }

  const groups = groupEdges(model, resolvedOptions);
  const { routeGroups, orderedGroups, nodesById } = groups;
  const meta = state.meta;
  if (resolvedOptions.rerouteEdgeIds) {
    const retained = yield* retainUnchangedRoutes(
      routeGroups.values(),
      resolvedOptions,
    );
    resolvedOptions.retainedMeta = retained;
    state.retainedMeta = retained;
  }
  yield* routeEdgeGroups(
    model,
    groups,
    resolvedOptions,
    meta,
    Boolean(state.skipManualReconciliation),
  );
  if (resolvedOptions.avoidNodes) {
    yield* resolveGroupCollisions(
      routeGroups.values(),
      model,
      nodesById,
      resolvedOptions,
      meta,
    );
  }
  if (
    !state.skipManualReconciliation &&
    model.edges.some((edge) => edge.routing?.bowPx !== undefined)
  ) {
    yield* separateAutomaticSiblingsFromManualRoutes(
      routeGroups.values(),
      model,
      nodesById,
      resolvedOptions,
      meta,
    );
  }
  if (
    (options.mode ?? "quality") === "quality" &&
    !resolvedOptions.avoidNodes
  ) {
    for (const [id, route] of meta)
      meta.set(id, { ...route, status: "unresolved" });
  }
  if (resolvedOptions.avoidNodes && !resolvedOptions.work.pending?.size) {
    yield* simplifyFinishedRoutes(
      orderedGroups,
      model,
      nodesById,
      resolvedOptions,
      meta,
    );
  }
  if (!resolvedOptions.avoidNodes) {
    state.result = meta;
    return meta;
  }

  const result = new Map<EdgeId, EdgeRoutingMeta>();
  for (const edges of routeGroups.values()) {
    const ordered =
      edges.length > 1 && edges[0]?.source !== edges[0]?.target
        ? orderParallelEdges(edges, resolvedOptions.previousMeta)
        : edges;
    for (const edge of ordered) {
      yield;
      const route = meta.get(edge.id);
      if (route) result.set(edge.id, route);
    }
  }
  state.result = result;
  return result;
}

export function edgeRoutingProgress(
  routes: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
) {
  const pendingEdgeIds: EdgeId[] = [];
  const unresolvedEdgeIds: EdgeId[] = [];
  for (const [id, route] of routes) {
    if (route.status === "pending") pendingEdgeIds.push(id);
    else if (route.status === "unresolved") unresolvedEdgeIds.push(id);
  }
  return { pendingEdgeIds, unresolvedEdgeIds };
}

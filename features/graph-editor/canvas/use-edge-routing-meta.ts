"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  initializeRustKernel,
  getRustKernelReady,
  subscribeRustKernel,
} from "../compute/rust-kernel";
import { runInSlices, runTaskSlice } from "../compute/run-in-slices";
import { computeRoutingInWorker } from "../compute/worker-client";

import type { GraphModel } from "../core/graph/model";
import { withMeasuredNodeGeometry } from "../adapters/browser/node-geometry";
import { observeCanvasTypography } from "../adapters/browser/canvas-typography";
import {
  edgeRoutingProgress,
  computeEdgeRouting,
  createEdgeRoutingTask,
  createEdgeRoutingCacheKey,
  createRoutingEdgeKey,
  type EdgeRoutes,
  type EdgeRoutingOptions,
} from "../core/layout/edge-routing";
import {
  emptyEdgeRoutingContinuitySnapshot,
  readPreviousAutomaticRoutingMeta,
  updateAutomaticRoutingSnapshot,
} from "../core/layout/edge-routing-continuity";

// A published route map is a snapshot. Selection, zoom and pointer updates can
// reuse its pending IDs without scanning every edge on each render.
function routingCache(key: string, meta: EdgeRoutes) {
  return { key, meta, pending: edgeRoutingProgress(meta).pendingEdgeIds };
}

const noRoutes = routingCache("empty", new Map());
const noHistory = emptyEdgeRoutingContinuitySnapshot();
const automaticOptions = { mode: "quality" } as const;
const simpleOptions = { mode: "simple" } as const;

function routingOptions(graph: GraphModel) {
  return graph.settings.autoEdgeRouting ? automaticOptions : simpleOptions;
}

function prepareRoutingGraph(
  graph: GraphModel,
  fontRevision: number,
  edgeKey: ReturnType<typeof createRoutingEdgeKey>,
) {
  if (!graph.edges.length)
    return { measuredGraph: graph, cacheKey: noRoutes.key };
  const measuredGraph = withMeasuredNodeGeometry(graph);
  const key = createEdgeRoutingCacheKey(
    measuredGraph,
    routingOptions(graph),
    edgeKey,
  );
  return { measuredGraph, cacheKey: `${fontRevision}:${key}` };
}

export function useEdgeRoutingMeta(graph: GraphModel) {
  const kernelReady = useSyncExternalStore(
    subscribeRustKernel,
    getRustKernelReady,
    () => false,
  );
  useEffect(() => {
    if (graph.nodes.length) void initializeRustKernel().catch(() => {});
  }, [graph.nodes.length]);

  const [fontRevision, setFontRevision] = useState(0);
  useEffect(
    () => observeCanvasTypography(() => setFontRevision((value) => value + 1)),
    [],
  );
  const edgeRoutingOptions = routingOptions(graph);
  const hasEdges = graph.edges.length > 0;
  const edgeKey = useMemo(
    () => createRoutingEdgeKey(graph.edges, graph.settings.weighted),
    [graph.edges, graph.settings.weighted],
  );
  const { measuredGraph, cacheKey } = useMemo(
    () => prepareRoutingGraph(graph, fontRevision, edgeKey),
    [graph, fontRevision, edgeKey],
  );
  const cacheRef = useRef<ReturnType<typeof routingCache> | null>(null);
  const routingSnapshotRef = useRef(noHistory);
  const [, setRouteRevision] = useState(0);

  if (!cacheRef.current) {
    const provisional = edgeRoutingOptions.mode === "quality";
    cacheRef.current = hasEdges
      ? routingCache(
          provisional ? "" : cacheKey,
          computeEdgeRouting(measuredGraph, {
            mode: provisional ? "parallel" : "simple",
          }),
        )
      : noRoutes;
  }
  const cached = hasEdges ? cacheRef.current : noRoutes;

  const acceptRoutingMeta = useCallback(
    (model: GraphModel, meta: EdgeRoutes) => {
      const key =
        model === graph
          ? cacheKey
          : prepareRoutingGraph(model, fontRevision, edgeKey).cacheKey;
      cacheRef.current = routingCache(key, meta);
      routingSnapshotRef.current = updateAutomaticRoutingSnapshot(
        model,
        routingSnapshotRef.current,
        meta,
      );
    },
    [cacheKey, edgeKey, fontRevision, graph],
  );

  /**
   * The routes that a graph would get here if it took the place of the current
   * one. Null once `signal` is aborted.
   */
  const routeGraph = useCallback(
    async (model: GraphModel, signal: AbortSignal) => {
      if (signal.aborted) return null;
      if (model.edges.length === 0) return noRoutes.meta;
      const measuredModel = withMeasuredNodeGeometry(model);
      const base = routingOptions(model);
      let options: EdgeRoutingOptions = {
        ...base,
        previousMeta: readPreviousAutomaticRoutingMeta(
          model,
          routingSnapshotRef.current,
        ),
      };
      for (;;) {
        const meta: EdgeRoutes | null =
          // Each round finishes edges that the one before had to leave open.
          // eslint-disable-next-line no-await-in-loop
          (await computeRoutingInWorker(measuredModel, options, signal)) ??
          // eslint-disable-next-line no-await-in-loop
          (await runInSlices(
            createEdgeRoutingTask(measuredModel, options),
            signal,
          ));
        if (!meta || signal.aborted) return null;
        const { pendingEdgeIds } = edgeRoutingProgress(meta);
        if (pendingEdgeIds.length === 0) return meta;
        options = {
          ...base,
          previousMeta: meta,
          rerouteEdgeIds: new Set(pendingEdgeIds),
        };
      }
    },
    [],
  );

  const restartFallbackRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (kernelReady) restartFallbackRef.current?.();
  }, [kernelReady]);

  useEffect(() => {
    if (!hasEdges) {
      cacheRef.current = noRoutes;
      routingSnapshotRef.current = noHistory;
      return;
    }
    let frame: number | null = null;
    let cancelled = false;
    const controller = new AbortController();
    let sourceCache = cacheRef.current;
    let task: ReturnType<typeof createEdgeRoutingTask> | null = null;
    const pendingOptions = () => {
      const current = cacheRef.current;
      const pending = current?.key === cacheKey ? current.pending : null;
      if (pending && !pending.length) return null;
      return {
        ...edgeRoutingOptions,
        previousMeta: pending
          ? current!.meta
          : readPreviousAutomaticRoutingMeta(graph, routingSnapshotRef.current),
        rerouteEdgeIds: pending ? new Set(pending) : null,
      };
    };
    const restartFallback = () => {
      if (cancelled || cacheRef.current !== sourceCache || !task) return;
      task = null;
    };
    restartFallbackRef.current = restartFallback;
    const refine = () => {
      if (cancelled || cacheRef.current !== sourceCache) return;
      if (!task) {
        const options = pendingOptions();
        if (!options) return;
        task = createEdgeRoutingTask(measuredGraph, options);
      }
      const step = runTaskSlice(task);
      if (step.done) {
        const meta = step.value;
        acceptRoutingMeta(graph, meta);
        sourceCache = cacheRef.current;
        setRouteRevision((value) => value + 1);
        task = null;
        if (!sourceCache?.pending.length) return;
      }
      frame = requestAnimationFrame(refine);
    };
    const start = async () => {
      const options = pendingOptions();
      if (!options) return;
      const result = await computeRoutingInWorker(
        measuredGraph,
        options,
        controller.signal,
      );
      if (cancelled || cacheRef.current !== sourceCache) return;
      if (result) {
        acceptRoutingMeta(graph, result);
        setRouteRevision((value) => value + 1);
      } else {
        frame = requestAnimationFrame(refine);
      }
    };
    void start();
    return () => {
      cancelled = true;
      if (restartFallbackRef.current === restartFallback)
        restartFallbackRef.current = null;
      controller.abort();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [
    cacheKey,
    graph,
    hasEdges,
    measuredGraph,
    edgeRoutingOptions,
    acceptRoutingMeta,
  ]);

  return {
    edgeRoutingMeta: cached.meta,
    edgeRoutingOptions,
    acceptRoutingMeta,
    routeGraph,
    routingReady: cached.key === cacheKey && cached.pending.length === 0,
  };
}

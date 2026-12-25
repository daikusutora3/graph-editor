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
import { runInSlices } from "../compute/run-in-slices";
import { computeRoutingInWorker } from "../compute/worker-client";

import type { EdgeId, GraphModel } from "../core/graph/model";
import { withMeasuredNodeGeometry } from "../adapters/browser/node-geometry";
import { observeCanvasTypography } from "../adapters/browser/canvas-typography";
import {
  edgeRoutingProgress,
  computeEdgeRouting,
  createEdgeRoutingTask,
  createEdgeRoutingCacheKey,
  type EdgeRoutingMeta,
  type EdgeRoutingOptions,
} from "../core/layout/edge-routing";
import {
  emptyEdgeRoutingContinuitySnapshot,
  readPreviousAutomaticRoutingMeta,
  updateAutomaticRoutingSnapshot,
} from "../core/layout/edge-routing-continuity";

type RoutingMeta = ReadonlyMap<EdgeId, EdgeRoutingMeta>;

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
  const mode = graph.settings.autoEdgeRouting;
  const edgeRoutingOptions = useMemo(
    () => ({
      mode: mode ? ("quality" as const) : ("simple" as const),
    }),
    [mode],
  );

  const measured = useMemo(
    () => ({ graph: withMeasuredNodeGeometry(graph), fontRevision }),
    [graph, fontRevision],
  );
  const measuredGraph = measured.graph;
  const cacheKey = useMemo(
    () =>
      `${measured.fontRevision}:${createEdgeRoutingCacheKey(measured.graph, edgeRoutingOptions)}`,
    [edgeRoutingOptions, measured],
  );
  const cacheRef = useRef<{ key: string; meta: RoutingMeta } | null>(null);
  const routingSnapshotRef = useRef(emptyEdgeRoutingContinuitySnapshot());
  const [, setAsyncMeta] = useState<RoutingMeta | null>(null);

  if (!cacheRef.current) {
    cacheRef.current = {
      key: mode ? "" : cacheKey,
      meta: computeEdgeRouting(measuredGraph, {
        mode: mode ? "parallel" : "simple",
      }),
    };
  }
  const cached = cacheRef.current;
  const edgeRoutingMeta = cached.meta;

  const acceptRoutingMeta = useCallback(
    (model: GraphModel, meta: RoutingMeta) => {
      cacheRef.current = {
        key:
          model === graph
            ? cacheKey
            : `${measured.fontRevision}:${createEdgeRoutingCacheKey(withMeasuredNodeGeometry(model), { mode: model.settings.autoEdgeRouting ? "quality" : "simple" })}`,
        meta,
      };
      routingSnapshotRef.current = updateAutomaticRoutingSnapshot(
        model,
        routingSnapshotRef.current,
        meta,
      );
    },
    [cacheKey, measured, graph],
  );

  /**
   * The routes that a graph would get here if it took the place of the current
   * one. Null once `signal` is aborted.
   */
  const routeGraph = useCallback(
    async (model: GraphModel, signal: AbortSignal) => {
      const measuredModel = withMeasuredNodeGeometry(model);
      const base: EdgeRoutingOptions = {
        mode: model.settings.autoEdgeRouting ? "quality" : "simple",
      };
      let options: EdgeRoutingOptions = {
        ...base,
        previousMeta: readPreviousAutomaticRoutingMeta(
          model,
          routingSnapshotRef.current,
        ),
      };
      for (;;) {
        const meta: RoutingMeta | null =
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
    let frame: number | null = null;
    let cancelled = false;
    const controller = new AbortController();
    let sourceCache = cacheRef.current;
    let task: ReturnType<typeof createEdgeRoutingTask> | null = null;
    const pendingOptions = () => {
      const current = cacheRef.current;
      const pending =
        current?.key === cacheKey
          ? edgeRoutingProgress(current.meta).pendingEdgeIds
          : null;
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
      const deadline = performance.now() + 4;
      let step = task.next();
      while (!step.done && performance.now() < deadline) step = task.next();
      if (step.done) {
        const meta = step.value;
        acceptRoutingMeta(graph, meta);
        sourceCache = cacheRef.current;
        setAsyncMeta(meta);
        task = null;
        if (!edgeRoutingProgress(meta).pendingEdgeIds.length) return;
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
        setAsyncMeta(result);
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
  }, [cacheKey, graph, measuredGraph, edgeRoutingOptions, acceptRoutingMeta]);

  return {
    edgeRoutingMeta,
    edgeRoutingOptions,
    acceptRoutingMeta,
    routeGraph,
    routingReady:
      cached.key === cacheKey &&
      edgeRoutingProgress(edgeRoutingMeta).pendingEdgeIds.length === 0,
  };
}

"use client";

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import type { GraphModel } from "../core/graph/model";
import type { EdgeRoutes } from "../core/layout/edge-routing";
import type { GraphCanvasExportOptions } from "../core/view/types";

/**
 * Shows a whole graph, or only makes room for what was added out of view, or
 * only moves a changed graph out from under the open panel until that closes.
 */
type CanvasFitScope = "all" | "added" | "uncovered";
export type CanvasFitRequest = {
  id: number;
  graph: GraphModel;
  scope: CanvasFitScope;
};

/** A graph on the canvas together with the finished routes of its edges. */
type RoutedGraph = {
  graph: GraphModel;
  routes: EdgeRoutes;
};

type GraphCanvasApi = {
  editSelection: () => boolean;
  fitView: () => void;
  isGraphInView: () => boolean;
  exportPng: (detail: GraphCanvasExportOptions) => Promise<Blob>;
  resetZoom: () => void;
  /** Routes a graph the way the canvas would; null when aborted. */
  routeGraph: (
    graph: GraphModel,
    signal: AbortSignal,
  ) => Promise<RoutedGraph["routes"] | null>;
  /** Hands over the routes of a graph that is about to be committed. */
  adoptRoutes: (graph: GraphModel, routes: RoutedGraph["routes"]) => void;
};

type GraphCanvasApiContextValue = GraphCanvasApi & {
  notifyViewportSignature: (value: string) => void;
  notifyExportScaleSignature: (value: string) => void;
  notifyRoutedGraph: (value: RoutedGraph) => void;
  requestFit: (graph: GraphModel, scope?: CanvasFitScope) => void;
  completeFit: (id: number) => void;
  registerGraphCanvasApi: (api: GraphCanvasApi | null) => void;
};

const missingCanvasApi: GraphCanvasApi = {
  editSelection: () => false,
  fitView: () => {},
  isGraphInView: () => false,
  exportPng: () => Promise.reject(new Error("Graph canvas is not ready")),
  resetZoom: () => {},
  routeGraph: () => Promise.resolve(null),
  adoptRoutes: () => {},
};

const CanvasContext = createContext<ReturnType<
  typeof createCanvasState
> | null>(null);
const GraphCanvasFitContext = createContext<
  CanvasFitRequest | null | undefined
>(undefined);

function createSnapshotStore<T>(initialSnapshot: T) {
  let snapshot = initialSnapshot;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    getInitialSnapshot: () => initialSnapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (nextSnapshot: T) => {
      if (snapshot === nextSnapshot) return;
      snapshot = nextSnapshot;
      listeners.forEach((listener) => listener());
    },
  };
}

const skipSubscription = () => () => {};

function useSnapshot<T>(
  store: ReturnType<typeof createSnapshotStore<T>>,
  enabled: boolean,
) {
  return useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : store.getInitialSnapshot,
    store.getInitialSnapshot,
  );
}

/** One stable API per editor. Only active consumers subscribe to canvas changes. */
function createCanvasState(
  setFitRequest: Dispatch<SetStateAction<CanvasFitRequest | null>>,
) {
  const viewport = createSnapshotStore("");
  const exportScale = createSnapshotStore("");
  const routes = createSnapshotStore<RoutedGraph | null>(null);
  let canvas = missingCanvasApi;
  let fitId = 0;

  const api: GraphCanvasApiContextValue = {
    registerGraphCanvasApi: (next) => {
      canvas = next ?? missingCanvasApi;
    },
    editSelection: () => canvas.editSelection(),
    fitView: () => canvas.fitView(),
    isGraphInView: () => canvas.isGraphInView(),
    resetZoom: () => canvas.resetZoom(),
    routeGraph: (graph, signal) => canvas.routeGraph(graph, signal),
    adoptRoutes: (graph, meta) => canvas.adoptRoutes(graph, meta),
    exportPng: (detail) => canvas.exportPng(detail),
    notifyViewportSignature: viewport.set,
    notifyExportScaleSignature: exportScale.set,
    notifyRoutedGraph: routes.set,
    requestFit(graph, scope = "all") {
      const id = ++fitId;
      setFitRequest((waiting) => ({
        id,
        graph,
        // A fit that is still to come keeps clear of the panel as well.
        scope: scope === "uncovered" ? (waiting?.scope ?? scope) : scope,
      }));
    },
    completeFit(id) {
      setFitRequest((current) => (current?.id === id ? null : current));
    },
  };
  return { api, viewport, exportScale, routes };
}

export function GraphCanvasProvider({ children }: { children: ReactNode }) {
  const [fitRequest, setFitRequest] = useState<CanvasFitRequest | null>(null);
  const [canvas] = useState(() => createCanvasState(setFitRequest));

  return (
    <CanvasContext.Provider value={canvas}>
      <GraphCanvasFitContext.Provider value={fitRequest}>
        {children}
      </GraphCanvasFitContext.Provider>
    </CanvasContext.Provider>
  );
}

function useCanvasState() {
  const state = useContext(CanvasContext);
  if (!state) throw new Error("Missing GraphCanvasProvider");
  return state;
}

export function useGraphCanvasApi() {
  return useCanvasState().api;
}

export function useGraphCanvasFitRequest() {
  const request = useContext(GraphCanvasFitContext);
  if (request === undefined) {
    throw new Error(
      "useGraphCanvasFitRequest must be used within GraphCanvasProvider",
    );
  }
  return request;
}

export function useGraphCanvasViewportSignature(enabled: boolean) {
  return useSnapshot(useCanvasState().viewport, enabled);
}

export function useGraphCanvasExportScaleSignature(enabled: boolean) {
  return useSnapshot(useCanvasState().exportScale, enabled);
}

/** The latest graph whose edges are all routed, or null while disabled. */
export function useRoutedGraph(enabled: boolean) {
  return useSnapshot(useCanvasState().routes, enabled);
}

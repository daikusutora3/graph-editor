"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { EdgeId, GraphModel } from "../core/graph/model";
import type { EdgeRoutingMeta } from "../core/layout/edge-routing";

/**
 * Shows a whole graph, or only makes room for what was added out of view, or
 * only moves a changed graph out from under the open panel until that closes.
 */
export type CanvasFitScope = "all" | "added" | "uncovered";
export type CanvasFitRequest = {
  id: number;
  graph: GraphModel;
  scope: CanvasFitScope;
};

/** A graph on the canvas together with the finished routes of its edges. */
export type RoutedGraph = {
  graph: GraphModel;
  routes: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
};

import type { GraphCanvasExportOptions } from "./graph-canvas-types";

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

const GraphCanvasApiContext = createContext<GraphCanvasApiContextValue | null>(
  null,
);
const GraphCanvasFitContext = createContext<
  CanvasFitRequest | null | undefined
>(undefined);

function createSnapshotStore<T>(initialSnapshot: T) {
  let snapshot = initialSnapshot;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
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

const GraphCanvasViewportContext = createContext<ReturnType<
  typeof createSnapshotStore<string>
> | null>(null);
const GraphCanvasExportScaleContext = createContext<ReturnType<
  typeof createSnapshotStore<string>
> | null>(null);
const GraphCanvasRoutesContext = createContext<ReturnType<
  typeof createSnapshotStore<RoutedGraph | null>
> | null>(null);
const defaultViewportSnapshot = () => "";
const noRoutedGraph = () => null;
const skipSubscription = () => () => {};

export function GraphCanvasProvider({ children }: { children: ReactNode }) {
  const [fitRequest, setFitRequest] = useState<CanvasFitRequest | null>(null);
  const [viewportStore] = useState(() => createSnapshotStore(""));
  const [exportScaleStore] = useState(() => createSnapshotStore(""));
  const [routesStore] = useState(() =>
    createSnapshotStore<RoutedGraph | null>(null),
  );
  const fitId = useRef(0);
  const requestFit = useCallback(
    (graph: GraphModel, scope: CanvasFitScope = "all") => {
      const id = ++fitId.current;
      setFitRequest((waiting) => ({
        id,
        graph,
        // A fit that is still to come keeps clear of the panel as well.
        scope: scope === "uncovered" ? (waiting?.scope ?? scope) : scope,
      }));
    },
    [],
  );
  const completeFit = useCallback((id: number) => {
    setFitRequest((current) => (current?.id === id ? null : current));
  }, []);
  const apiRef = useRef<GraphCanvasApi | null>(null);
  const registerGraphCanvasApi = useCallback((api: GraphCanvasApi | null) => {
    apiRef.current = api;
  }, []);

  const value = useMemo<GraphCanvasApiContextValue>(
    () => ({
      editSelection: () => (apiRef.current ?? missingCanvasApi).editSelection(),
      fitView: () => (apiRef.current ?? missingCanvasApi).fitView(),
      isGraphInView: () => (apiRef.current ?? missingCanvasApi).isGraphInView(),
      resetZoom: () => (apiRef.current ?? missingCanvasApi).resetZoom(),
      routeGraph: (graph, signal) =>
        (apiRef.current ?? missingCanvasApi).routeGraph(graph, signal),
      adoptRoutes: (graph, routes) =>
        (apiRef.current ?? missingCanvasApi).adoptRoutes(graph, routes),
      notifyViewportSignature: viewportStore.set,
      notifyExportScaleSignature: exportScaleStore.set,
      notifyRoutedGraph: routesStore.set,
      requestFit,
      completeFit,
      exportPng: (detail) =>
        (apiRef.current ?? missingCanvasApi).exportPng(detail),
      registerGraphCanvasApi,
    }),
    [
      requestFit,
      completeFit,
      registerGraphCanvasApi,
      viewportStore,
      exportScaleStore,
      routesStore,
    ],
  );

  return (
    <GraphCanvasApiContext.Provider value={value}>
      <GraphCanvasFitContext.Provider value={fitRequest}>
        <GraphCanvasViewportContext.Provider value={viewportStore}>
          <GraphCanvasExportScaleContext.Provider value={exportScaleStore}>
            <GraphCanvasRoutesContext.Provider value={routesStore}>
              {children}
            </GraphCanvasRoutesContext.Provider>
          </GraphCanvasExportScaleContext.Provider>
        </GraphCanvasViewportContext.Provider>
      </GraphCanvasFitContext.Provider>
    </GraphCanvasApiContext.Provider>
  );
}

export function useGraphCanvasApi() {
  const context = useContext(GraphCanvasApiContext);

  if (!context) {
    throw new Error(
      "useGraphCanvasApi must be used within GraphCanvasProvider",
    );
  }

  return context;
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
  const store = useContext(GraphCanvasViewportContext);
  if (!store) {
    throw new Error(
      "useGraphCanvasViewportSignature must be used within GraphCanvasProvider",
    );
  }
  return useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : defaultViewportSnapshot,
    defaultViewportSnapshot,
  );
}

export function useGraphCanvasExportScaleSignature(enabled: boolean) {
  const store = useContext(GraphCanvasExportScaleContext);
  if (!store) {
    throw new Error(
      "useGraphCanvasExportScaleSignature must be used within GraphCanvasProvider",
    );
  }
  return useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : defaultViewportSnapshot,
    defaultViewportSnapshot,
  );
}

/** The latest graph whose edges are all routed, or null while disabled. */
export function useRoutedGraph(enabled: boolean) {
  const store = useContext(GraphCanvasRoutesContext);
  if (!store) {
    throw new Error("useRoutedGraph must be used within GraphCanvasProvider");
  }
  return useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : noRoutedGraph,
    noRoutedGraph,
  );
}

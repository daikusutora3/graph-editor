"use client";

import cytoscape, { type Core } from "cytoscape";
import type { MutableRefObject, RefObject } from "react";
import { useEffect, useRef, useState } from "react";

import {
  createGraphCanvasStylesheet,
  readSelectionRingScale,
} from "./cytoscape-styles";
import { type graphModelToCytoscapeElements } from "./cytoscape-adapter";
import { withCytoscapeBatch } from "./cytoscape-batch";
import type { GraphModel } from "../../core/graph/model";
import type {
  SelectionState,
  EditorMode,
  EditorLayout,
  EditorView,
} from "../../core/view/types";

import {
  fitGraphToCanvas,
  keepGraphInView,
  makeRoomForGraph,
  uncoverGraph,
} from "./graph-canvas-fit";
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  readCanvasPalette,
  readZoomPercent,
  syncCytoscapeSelection,
} from "./graph-canvas-viewport";
import { withSuppressedSelectionSync } from "./selection-sync-guard";
import { syncCytoscapeElements } from "./graph-canvas-elements-sync";
import {
  refreshCytoscapeGeometry,
  refreshCytoscapeStyle,
} from "./graph-canvas-geometry-refresh";
import { afterCytoscapeRender } from "./graph-canvas-render-request";
import { resizeCytoscapeCanvas } from "./graph-canvas-resize";
import { keepThinLinesWhole } from "./graph-canvas-thin-lines";
import { readGraphViewportPan } from "./cytoscape-coordinates";
import { startVisibleTimeout } from "../browser/visible-timeout";
import { observeCanvasTypography } from "../browser/canvas-typography";

import type { PanelFit } from "../../canvas/graph-canvas-panel-fit";
import type { CanvasFitRequest } from "../../canvas/GraphCanvasProvider";

type UseGraphCanvasLifecycleOptions = {
  routingReady: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  cyRef: MutableRefObject<Core | null>;
  elements: ReturnType<typeof graphModelToCytoscapeElements>;
  layout: EditorLayout;
  view: EditorView;
  graph: GraphModel;
  mode: EditorMode;
  selection: SelectionState;
  selectionRef: MutableRefObject<SelectionState>;
  draggingNodeIdsRef: MutableRefObject<ReadonlySet<string>>;
  fitRequest: CanvasFitRequest | null;
  completeFit: (id: number) => void;
  /** Set while the graph sits beside an open panel. */
  panelFitRef: MutableRefObject<PanelFit | null>;
  flushRenderedHitboxes: (cy: Core) => void;
  setZoomPercent: (value: number) => void;
  notifyViewportSignature: (value: string) => void;
  notifyExportScaleSignature: (value: string) => void;
  suppressSelectionSyncRef: MutableRefObject<boolean>;
  updateRenderedHitboxes: (cy: Core) => void;
  panRenderedHitboxes: (cy: Core) => void;
};

export function useGraphCanvasLifecycle({
  routingReady,
  containerRef,
  cyRef,
  elements,
  layout,
  view,
  graph,
  mode,
  selection,
  selectionRef,
  draggingNodeIdsRef,
  fitRequest,
  completeFit,
  panelFitRef,
  flushRenderedHitboxes,
  setZoomPercent,
  notifyViewportSignature,
  notifyExportScaleSignature,
  suppressSelectionSyncRef,
  updateRenderedHitboxes,
  panRenderedHitboxes,
}: UseGraphCanvasLifecycleOptions) {
  const [displayReady, setDisplayReady] = useState(false);
  const [displayError, setDisplayError] = useState(false);
  const [paintedElements, setPaintedElements] = useState<
    typeof elements | null
  >(null);
  const paintedElementsRef = useRef<typeof elements | null>(null);
  const initialGeometryRef = useRef(true);
  const initialFitRef = useRef(true);
  const requestRef = useRef(0);
  const arrowScaleRef = useRef(graph.settings.arrowScale);
  const flushRenderedHitboxesRef = useRef(flushRenderedHitboxes);
  const setZoomPercentRef = useRef(setZoomPercent);
  const notifyViewportSignatureRef = useRef(notifyViewportSignature);
  const notifyExportScaleSignatureRef = useRef(notifyExportScaleSignature);
  const layoutRef = useRef(layout);
  const updateRenderedHitboxesRef = useRef(updateRenderedHitboxes);
  const panRenderedHitboxesRef = useRef(panRenderedHitboxes);
  const keepViewRef = useRef<(cy: Core) => void>(() => {});
  arrowScaleRef.current = graph.settings.arrowScale;
  flushRenderedHitboxesRef.current = flushRenderedHitboxes;
  setZoomPercentRef.current = setZoomPercent;
  notifyViewportSignatureRef.current = notifyViewportSignature;
  notifyExportScaleSignatureRef.current = notifyExportScaleSignature;
  layoutRef.current = layout;
  updateRenderedHitboxesRef.current = updateRenderedHitboxes;
  panRenderedHitboxesRef.current = panRenderedHitboxes;
  const rememberFit = (cy: Core, besidePanel: boolean) => {
    panelFitRef.current = besidePanel
      ? { nodes: graph.nodes, viewport: readViewportSignature(cy) }
      : null;
  };
  const uncover = (cy: Core) => {
    const last = panelFitRef.current;
    const isBeside = last?.viewport === readViewportSignature(cy);
    const restore = uncoverGraph(cy, layoutRef.current);
    if (!isBeside && !restore) return;
    panelFitRef.current = {
      nodes: graph.nodes,
      viewport: readViewportSignature(cy),
      restore: isBeside ? last.restore : (restore ?? undefined),
    };
  };
  keepViewRef.current = (cy) => {
    const fit = keepGraphInView(cy, layout);
    if (fit) rememberFit(cy, fit.besidePanel);
  };

  useEffect(() => {
    if (!fitRequest) return;
    return startVisibleTimeout(() => completeFit(fitRequest.id), 10_000);
  }, [fitRequest, completeFit]);

  useEffect(() => {
    if (displayReady) return;
    return startVisibleTimeout(() => setDisplayError(true), 10_000);
  }, [displayReady]);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    let cy: Core;
    try {
      cy = cytoscape({
        container: containerRef.current,

        elements: [],
        style: createGraphCanvasStylesheet(
          readCanvasPalette(),
          graph.settings.arrowScale,
        ),
        layout: { name: "preset", fit: false },
        boxSelectionEnabled: mode === "select",
        selectionType: "single",
        autoungrabify: true,
        autounselectify: mode !== "select",
        minZoom: MIN_CANVAS_ZOOM,
        maxZoom: MAX_CANVAS_ZOOM,
      });
      keepThinLinesWhole(cy);
    } catch {
      setDisplayError(true);
      return;
    }
    initialFitRef.current = true;
    initialGeometryRef.current = true;
    paintedElementsRef.current = null;
    setPaintedElements(null);
    setDisplayReady(false);
    setDisplayError(false);
    cyRef.current = cy;
    return () => {
      requestRef.current++;
      cy.removeAllListeners();
      cy.destroy();
      cyRef.current = null;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, cyRef]);

  useEffect(() => {
    const container = containerRef.current;
    const cy = cyRef.current;

    if (!container || !cy) {
      return;
    }

    const observer = new ResizeObserver(() => {
      if (cy.destroyed()) {
        return;
      }

      resizeCytoscapeCanvas(cy, () => keepViewRef.current(cy));
      updateRenderedHitboxesRef.current(cy);
      setZoomPercentRef.current(readZoomPercent(cy));
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, [containerRef, cyRef]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    const updateCanvasTheme = () => {
      if (cy.destroyed()) {
        return;
      }

      cy.style(
        createGraphCanvasStylesheet(readCanvasPalette(), arrowScaleRef.current),
      );
      refreshCytoscapeGeometry(cy.elements());
      cy.resize();
      updateRenderedHitboxesRef.current(cy);
    };

    const stopTypography = observeCanvasTypography(updateCanvasTheme);
    const observer = new MutationObserver(updateCanvasTheme);
    observer.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
      attributes: true,
    });

    return () => {
      observer.disconnect();
      stopTypography();
    };
  }, [cyRef]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    cy.style(
      createGraphCanvasStylesheet(
        readCanvasPalette(),
        graph.settings.arrowScale,
      ),
    );
    refreshCytoscapeGeometry(cy.collection(cy.edges()));
    cy.resize();
    updateRenderedHitboxesRef.current(cy);
  }, [cyRef, graph.settings.arrowScale]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    const shouldReveal = initialFitRef.current;
    const shouldFit = fitRequest?.graph === graph;
    if (fitRequest && !shouldFit) completeFit(fitRequest.id);
    const request = ++requestRef.current;
    const fitToGraph = () => {
      const scope = shouldReveal ? "all" : fitRequest?.scope;
      if (scope === "added") makeRoomForGraph(cy, layoutRef.current);
      else if (scope === "uncovered") uncover(cy);
      else rememberFit(cy, fitGraphToCanvas(cy, layoutRef.current));
      updateRenderedHitboxesRef.current(cy);
      setZoomPercentRef.current(readZoomPercent(cy));
    };

    const synced = withSuppressedSelectionSync(suppressSelectionSyncRef, () =>
      withCytoscapeBatch(cy, () => {
        const result = syncCytoscapeElements(
          cy,
          elements,
          draggingNodeIdsRef.current,
        );
        syncCytoscapeSelection(cy, selectionRef.current);
        return result;
      }),
    );

    cy.userZoomingEnabled(elements.length > 0);

    const needsPaint =
      shouldReveal || shouldFit || paintedElementsRef.current !== elements;
    const cancelRender =
      routingReady && needsPaint
        ? afterCytoscapeRender(
            cy,
            () => request === requestRef.current,
            () => {
              flushRenderedHitboxesRef.current(cy);
              paintedElementsRef.current = elements;
              setPaintedElements(elements);
              initialFitRef.current = false;
              setDisplayReady(true);
              setDisplayError(false);
              if (shouldFit && fitRequest) completeFit(fitRequest.id);
            },
          )
        : null;

    refreshCytoscapeGeometry(
      initialGeometryRef.current ? cy.elements() : synced.changedElements,
    );
    initialGeometryRef.current = false;

    if (routingReady && needsPaint) {
      if (shouldReveal || shouldFit) fitToGraph();
      cy.forceRender();
    } else {
      updateRenderedHitboxesRef.current(cy);
    }
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (requestRef.current === request) requestRef.current = request + 1;
      cancelRender?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cyRef,
    elements,
    routingReady,
    fitRequest,
    completeFit,
    draggingNodeIdsRef,
    graph,
    panelFitRef,
    selectionRef,
    suppressSelectionSyncRef,
  ]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    resizeCytoscapeCanvas(cy);
    // Other toolbars, or the text beside the canvas, change the free area too.
    keepViewRef.current(cy);
    flushRenderedHitboxesRef.current(cy);
    setZoomPercentRef.current(readZoomPercent(cy));
    // Dragging the TikZ divider only resizes the free area, not Cytoscape.
    const dock = cy
      .container()
      ?.closest("[data-layout]")
      ?.querySelector("[data-editor-dock]");
    if (!dock) return;
    let width = dock.getBoundingClientRect().width;
    const observer = new ResizeObserver(() => {
      const next = dock.getBoundingClientRect().width;
      if (cy.destroyed() || !next || next === width) return;
      width = next;
      keepViewRef.current(cy);
      flushRenderedHitboxesRef.current(cy);
      setZoomPercentRef.current(readZoomPercent(cy));
    });
    observer.observe(dock);
    return () => observer.disconnect();
  }, [cyRef, layout, view]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy || suppressSelectionSyncRef.current) {
      return;
    }

    withSuppressedSelectionSync(suppressSelectionSyncRef, () => {
      withCytoscapeBatch(cy, () => {
        syncCytoscapeSelection(cy, selection);
      });
    });
  }, [cyRef, selection, suppressSelectionSyncRef]);

  useEffect(() => {
    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    const updateExportSnapshots = () => {
      if (cy.destroyed()) return;
      notifyViewportSignatureRef.current(readViewportSignature(cy));
      notifyExportScaleSignatureRef.current(readExportScaleSignature(cy));
    };
    const updateCanvasOverlay = () => {
      if (cy.destroyed()) {
        return;
      }

      panRenderedHitboxesRef.current(cy);
      notifyViewportSignatureRef.current(readViewportSignature(cy));
    };
    let selectionRingScale = readSelectionRingScale(cy);
    const updateZoomOverlay = () => {
      if (cy.destroyed()) {
        return;
      }

      const nextRingScale = readSelectionRingScale(cy);
      if (nextRingScale !== selectionRingScale) {
        selectionRingScale = nextRingScale;
        refreshCytoscapeStyle(cy.elements(":selected"));
      }
      updateRenderedHitboxesRef.current(cy);
      setZoomPercentRef.current(readZoomPercent(cy));
      updateExportSnapshots();
    };

    const canvasWindow = cy.container()?.ownerDocument.defaultView ?? window;
    let resolutionQuery: MediaQueryList | null = null;
    const watchResolution = () => {
      resolutionQuery?.removeEventListener("change", updateResolution);
      resolutionQuery = canvasWindow.matchMedia(
        `(resolution: ${readCanvasPixelRatio(cy)}dppx)`,
      );
      resolutionQuery.addEventListener("change", updateResolution);
    };
    const updateResolution = () => {
      if (cy.destroyed()) return;

      resizeCytoscapeCanvas(cy);
      flushRenderedHitboxesRef.current(cy);
      updateExportSnapshots();

      watchResolution();
    };

    updateExportSnapshots();
    watchResolution();
    canvasWindow.addEventListener("resize", updateExportSnapshots);
    cy.on("pan", updateCanvasOverlay);
    cy.on("zoom resize", updateZoomOverlay);

    return () => {
      canvasWindow.removeEventListener("resize", updateExportSnapshots);
      resolutionQuery?.removeEventListener("change", updateResolution);
      if (!cy.destroyed()) {
        cy.off("pan", updateCanvasOverlay);
        cy.off("zoom resize", updateZoomOverlay);
      }
    };
  }, [cyRef]);
  return {
    displayReady,
    displayError,
    renderReady: routingReady && paintedElements === elements,
  };
}

export function readViewportSignature(cy: Core) {
  const pan = readGraphViewportPan(cy);

  return JSON.stringify([
    cy.zoom(),
    pan.x,
    pan.y,
    cy.width(),
    cy.height(),
    readCanvasPixelRatio(cy),
  ]);
}

function readExportScaleSignature(cy: Core) {
  return JSON.stringify([cy.zoom(), readCanvasPixelRatio(cy)]);
}

function readCanvasPixelRatio(cy: Core) {
  return cy.container()?.ownerDocument.defaultView?.devicePixelRatio || 1;
}

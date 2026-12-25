"use client";
import { integrityCopy } from "../i18n/integrity-copy";
import { Button } from "@/components/ui/controls";

import type { Core } from "cytoscape";
import { getCytoscapeElement } from "../adapters/cytoscape/cytoscape-ids";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { cn } from "@/lib/utils";

import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Activity,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { graphModelToCytoscapeElements } from "../adapters/cytoscape/cytoscape-adapter";
import { readGraphViewportPan } from "../adapters/cytoscape/cytoscape-coordinates";
import {
  measureNodeWidth,
  withMeasuredNodeGeometry,
} from "../adapters/browser/node-geometry";
import { releaseControlFocus } from "../adapters/browser/shortcut-targets";
import { readCanvasPalette } from "../adapters/cytoscape/graph-canvas-viewport";
import { updateEdgeCommand } from "../core/graph/graph-intents";

import type { NodeId } from "../core/graph/model";
import {
  edgeDraftAtom,
  editorLayoutAtom,
  editorModeAtom,
  editorPanelAtom,
  editorViewAtom,
  rangeSelectionFilterAtom,
  selectionAtom,
} from "../shell/state/editor-atoms";
import { graphAtom } from "../shell/state/graph-atoms";
import {
  deleteSelectionAtom,
  executeCommandAtom,
} from "../shell/state/history-atoms";

import { SelectionActionBar } from "./SelectionActionBar";
import { GraphContextMenu } from "./GraphContextMenu";
import { useGraphCanvasContextActions } from "./graph-canvas-context-actions";
import type { GraphContextMenuTarget } from "./graph-canvas-types";
import { getGraphCanvasViewState } from "./graph-canvas-view-state";
import { useEditFeedback } from "./graph-canvas-edit-feedback";
import { useHtmlNodeDrag } from "./graph-canvas-html-node-drag";
import { useGraphImageExport } from "../adapters/cytoscape/graph-canvas-image-export";
import { useCytoscapeInteractionEvents } from "./graph-canvas-interaction-events";
import { useGraphInlineEdit } from "./graph-canvas-inline-edit-state";
import { useGraphCanvasLifecycle } from "../adapters/cytoscape/graph-canvas-lifecycle";
import { useGraphCanvasModeEffects } from "./graph-canvas-mode-effects";
import { type PanelFit, useRefitAfterPanel } from "./graph-canvas-panel-fit";
import { useRenderedHitboxes } from "./graph-canvas-rendered-hitboxes";
import { useGraphCanvasSelectionActions } from "./graph-canvas-selection-actions";
import { useEdgePointer } from "./graph-canvas-edge-pointer";
import { useZoomGestures } from "./graph-canvas-zoom-gestures";
import { useRangeSelectionPointerForwarding } from "./graph-canvas-range-selection-forwarding";
import { useRangeSelectionPreview } from "./graph-canvas-range-selection-preview";
import { useGraphCanvasViewportActions } from "./graph-canvas-viewport-actions";
import { useEdgeRoutingMeta } from "./use-edge-routing-meta";
import { useGraphEditingActions } from "./use-graph-editing-actions";
import { findNodeCreationPosition } from "./graph-canvas-node-creation";
import { NodeCreationAction } from "../ui/chrome/NodeCreationAction";
import { readEditorChromeInsets } from "../adapters/browser/editor-chrome-insets";
import { useRangeSelectionKey } from "./use-range-selection-key";
import {
  rangeSelectionFilterFromModifiers,
  type RangeSelectionFilter,
} from "./range-selection-filter";
import { nudgeEdgeBend } from "../core/layout/edge-route-geometry";
import { describeSelection } from "./selection-actions";
import { useI18n } from "../i18n/I18nProvider";
import { useAnimatedNullableState } from "../ui/hooks/use-panel-presence";
import {
  type EdgeBend,
  EdgeNodeHitboxes,
  SelectEdgeHitboxes,
  SelectNodeHitboxes,
} from "./GraphCanvasHitboxOverlays";
import {
  EdgeDraftLine,
  EditFeedbackNodes,
  FitToViewButton,
  InlineEditForm,
  ZoomBadge,
  ZoomControls,
} from "./GraphCanvasOverlays";
import {
  useGraphCanvasApi,
  useGraphCanvasFitRequest,
} from "./GraphCanvasProvider";

const BEND_STEP_PX = 48;

export function GraphCanvas() {
  const [attempt, setAttempt] = useState(0);
  const retryDisplay = useCallback(() => setAttempt((value) => value + 1), []);
  return <GraphCanvasSession key={attempt} retryDisplay={retryDisplay} />;
}

function GraphCanvasSession({ retryDisplay }: { retryDisplay: () => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const getZoom = useCallback(() => cyRef.current?.zoom() ?? 1, []);
  const draggingNodeIdsRef = useRef<ReadonlySet<NodeId>>(new Set());
  const suppressSelectionSyncRef = useRef(false);
  const rangeSelectionKeyActive = useRangeSelectionKey();
  const rangeSelectionFilter = useAtomValue(rangeSelectionFilterAtom);
  const [zoomPercent, setZoomPercent] = useState(100);
  const {
    openValue: contextMenuTarget,
    panelPresence: contextMenuPresence,
    setValue: setContextMenuTarget,
  } = useAnimatedNullableState<GraphContextMenuTarget>();

  const graph = useAtomValue(graphAtom);
  const layout = useAtomValue(editorLayoutAtom);
  const panelOpen = useAtomValue(editorPanelAtom) !== null;
  const view = useAtomValue(editorViewAtom);
  // On phones the text takes the place of the canvas instead of a part of it.
  const covered = view === "tikz" && layout === "mobile";
  // Beside the text, a wide window has only as much room as a medium one.
  const barLayout =
    view === "tikz" && layout === "desktop" ? "compact" : layout;
  const mode = useAtomValue(editorModeAtom);
  const [edgeDraft, setEdgeDraft] = useAtom(edgeDraftAtom);
  const selection = useAtomValue(selectionAtom);
  const setSelection = useSetAtom(selectionAtom);
  const executeCommand = useSetAtom(executeCommandAtom);
  const deleteSelection = useSetAtom(deleteSelectionAtom);
  const {
    registerGraphCanvasApi,
    completeFit,
    notifyViewportSignature,
    notifyExportScaleSignature,
    notifyRoutedGraph,
  } = useGraphCanvasApi();
  const fitRequest = useGraphCanvasFitRequest();
  const panelFitRef = useRef<PanelFit | null>(null);

  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const edgeSourceNodeIdRef = useRef(edgeDraft);
  edgeSourceNodeIdRef.current = edgeDraft;
  const rangeSelectionFilterRef = useRef<RangeSelectionFilter>("all");

  const exportPng = useGraphImageExport({
    cyRef,
    selectionRef,
    suppressSelectionSyncRef,
    edgeSourceNodeIdRef,
  });
  const { editFeedback, showEditFeedback } = useEditFeedback();
  const {
    edgeLabelHitboxes,
    flushRenderedHitboxes,
    hitboxLayerRef,
    isGraphOutOfView,
    nodeHitboxes,
    panRenderedHitboxes,
    updateRenderedHitboxes,
  } = useRenderedHitboxes({ draggingNodeIdsRef, layout, graph, mode });

  const {
    edgeRoutingMeta,
    edgeRoutingOptions,
    acceptRoutingMeta,
    routeGraph,
    routingReady,
  } = useEdgeRoutingMeta(graph);
  useEffect(() => {
    if (routingReady) notifyRoutedGraph({ graph, routes: edgeRoutingMeta });
  }, [edgeRoutingMeta, graph, notifyRoutedGraph, routingReady]);

  const elements = useMemo(() => {
    return graphModelToCytoscapeElements(graph, {
      edgeRoutingMeta,
      edgeRoutingOptions,
    });
  }, [edgeRoutingMeta, edgeRoutingOptions, graph]);
  const graphHasElements = elements.length > 0;

  const { addNodeAtGraphPosition, drawEdgeFromNode } = useGraphEditingActions({
    edgeDraft,
    executeCommand,
    graph,
    setEdgeDraft,
    showEditFeedback,
  });
  const addNodeInView = useCallback(
    (actionHeight: number) => {
      const cy = cyRef.current;
      if (!cy || cy.destroyed() || mode !== "node") return null;
      const palette = readCanvasPalette();
      const position = findNodeCreationPosition(
        withMeasuredNodeGeometry(graph, palette),
        {
          width: cy.width(),
          height: cy.height(),
          pan: readGraphViewportPan(cy),
          zoom: cy.zoom(),
        },
        layout,
        {
          nodeSize: palette.nodeSize,
          actionHeight,
          viewportInsets: containerRef.current
            ? readEditorChromeInsets(containerRef.current)
            : undefined,
          newNodeWidth: measureNodeWidth(
            graph.settings.showNodeLabels
              ? String(graph.nodes.length + graph.settings.indexBase)
              : "",
            palette,
          ),
        },
      );
      if (!position) return null;
      const node = addNodeAtGraphPosition(position);
      if (node) setSelection({ nodeIds: [node.id], edgeIds: [] });
      return node;
    },
    [addNodeAtGraphPosition, layout, graph, mode, setSelection],
  );

  const {
    hitboxPointFromPointer,
    selectEdge,
    selectNode,
    syncContextSelection,
  } = useGraphCanvasSelectionActions({
    hitboxLayerRef,
    selectionRef,
    setSelection,
  });
  const edgePointer = useEdgePointer({
    active: mode === "edge",
    hitboxPointFromPointer,
    nodeHitboxes,
  });
  useZoomGestures({ containerRef, hitboxLayerRef });

  const { displayReady, displayError, renderReady } = useGraphCanvasLifecycle({
    routingReady,
    containerRef,
    cyRef,
    elements,
    layout,
    view,
    graph,
    mode,
    fitRequest,
    completeFit,
    panelFitRef,
    draggingNodeIdsRef,
    selection,
    selectionRef,
    flushRenderedHitboxes,
    setZoomPercent,
    notifyViewportSignature,
    notifyExportScaleSignature,
    suppressSelectionSyncRef,
    updateRenderedHitboxes,
    panRenderedHitboxes: (cy) => {
      panRenderedHitboxes(cy);
      edgePointer.layerMoved();
    },
  });

  const inlineEditState = useGraphInlineEdit({
    contextMenuTarget,
    cyRef,
    edgeLabelHitboxes,
    executeCommand,
    graph,
    mode,
    nodeHitboxes,
    selection,
    setContextMenuTarget,
    syncContextSelection,
    zoomPercent,
  });
  const {
    actions: inlineEditActions,
    cancelInlineEdit,
    composingRef: inlineEditComposingRef,
    edit: inlineEdit,
    inputRef: inlineLabelInputRef,
    openEdgeInlineEdit,
    openNodeLabelEdit,
    position: inlineEditPosition,
    setInlineEdit,
    style: inlineEditStyle,
  } = inlineEditState;

  useGraphCanvasModeEffects({
    contextMenuTarget,
    cyRef,
    edgeDraft,
    graph,
    mode,
    setContextMenuTarget,
    setEdgeDraft,
    setInlineEdit,
    setSelection,
  });

  const htmlNodeDrag = useHtmlNodeDrag({
    acceptRoutingMeta,
    cyRef,
    draggingNodeIdsRef,
    edgeRoutingMeta,
    edgeRoutingOptions,
    executeCommand,
    graph,
    selectionRef,
    setSelection,
    updateRenderedHitboxes,
  });

  const cancelHtmlNodeDrag = htmlNodeDrag.cancel;
  useLayoutEffect(() => {
    if (mode !== "select") {
      cancelHtmlNodeDrag();
    }
  }, [cancelHtmlNodeDrag, mode]);

  const {
    fitView,
    isGraphInView,
    maxZoom,
    minZoom,
    resetCanvasZoom,
    zoomCanvas,
  } = useGraphCanvasViewportActions({
    canZoom: graphHasElements,
    layout,
    cyRef,
    flushRenderedHitboxes,
    setZoomPercent,
  });
  useRefitAfterPanel({ cyRef, fitView, graph, panelFitRef, panelOpen });

  const editSelectedNode = useCallback(() => {
    const nodeId = selectionRef.current.nodeIds[0];
    const hitbox = nodeHitboxes.find((node) => node.id === nodeId);

    if (nodeId && hitbox) {
      openNodeLabelEdit(nodeId, { x: hitbox.x, y: hitbox.y });
    }
  }, [nodeHitboxes, openNodeLabelEdit]);
  const editSelectedEdge = useCallback(() => {
    const edgeId = selectionRef.current.edgeIds[0];
    const hitbox = edgeLabelHitboxes.find((edge) => edge.id === edgeId);

    if (edgeId && hitbox) {
      openEdgeInlineEdit(edgeId, { x: hitbox.x, y: hitbox.y });
    }
  }, [edgeLabelHitboxes, openEdgeInlineEdit]);
  const editSelection = useCallback(() => {
    if (mode !== "select") return false;
    const current = selectionRef.current;

    if (current.nodeIds.length === 1 && current.edgeIds.length === 0) {
      editSelectedNode();
      return true;
    }

    if (current.edgeIds.length === 1 && current.nodeIds.length === 0) {
      editSelectedEdge();
      return true;
    }

    return false;
  }, [editSelectedEdge, editSelectedNode, mode]);

  useEffect(() => {
    registerGraphCanvasApi({
      editSelection,
      fitView,
      isGraphInView,
      exportPng,
      resetZoom: resetCanvasZoom,
      routeGraph,
      adoptRoutes: acceptRoutingMeta,
    });

    return () => registerGraphCanvasApi(null);
  }, [
    acceptRoutingMeta,
    editSelection,
    exportPng,
    fitView,
    isGraphInView,
    registerGraphCanvasApi,
    resetCanvasZoom,
    routeGraph,
  ]);

  const flushModeHitboxesRef = useRef(flushRenderedHitboxes);
  flushModeHitboxesRef.current = flushRenderedHitboxes;

  useLayoutEffect(() => {
    const cy = cyRef.current;
    if (mode === "select" && cy && !cy.destroyed())
      flushModeHitboxesRef.current(cy);
  }, [mode]);

  useEffect(() => {
    const cy = cyRef.current;

    if (cy && !cy.destroyed()) {
      flushModeHitboxesRef.current(cy);
    }
  }, [graph]);

  const {
    openEdgeContextMenu,
    openNodeContextMenu,
    reverseSelectionEdges,
    setSelectionColor,
  } = useGraphCanvasContextActions({
    cancelInlineEdit,
    executeCommand,
    hitboxLayerRef,
    setContextMenuTarget,
    syncContextSelection,
  });

  useCytoscapeInteractionEvents({
    cyRef,
    mode,
    onPlaceNode: addNodeAtGraphPosition,
    rangeSelectionFilterRef,
    setContextMenuTarget,
    setEdgeDraft,
    setSelection,
  });

  const viewState = getGraphCanvasViewState({
    edgeCursor: edgePointer.cursor,
    edgeDraft,
    edgeHoverNodeId: edgePointer.hoverNodeId,
    editFeedback,
    graph,
    inlineEditActive: Boolean(inlineEdit),
    nodeHitboxes,
    selection,
  });
  const rangeSelectionActive =
    mode === "select" && rangeSelectionKeyActive && !inlineEdit;
  const previewEdgeBow = useCallback(
    (edgeId: string, bend: EdgeBend) => {
      const edge = cyRef.current
        ? getCytoscapeElement(cyRef.current, edgeId)
        : null;

      if (!edge || edge.empty() || !edge.isEdge()) {
        return null;
      }

      edge.data({
        bow: bend.bowPx,
        controlPointDistances: [bend.bowPx],
        controlPointWeights: [bend.bowT],
      });

      const midpoint = edge.renderedMidpoint();

      return Number.isFinite(midpoint.x) && Number.isFinite(midpoint.y)
        ? { x: midpoint.x, y: midpoint.y }
        : null;
    },
    [cyRef],
  );
  const restoreEdgeRouting = useCallback(
    (edgeId: string) => {
      const meta = edgeRoutingMeta.get(edgeId);
      const edge = cyRef.current
        ? getCytoscapeElement(cyRef.current, edgeId)
        : null;

      if (!meta || !edge || edge.empty() || !edge.isEdge()) {
        return;
      }

      edge.data({
        bow: meta.bowPx,
        controlPointDistances: meta.controlPointDistancesPx,
        controlPointWeights: meta.controlPointWeights,
      });
    },
    [cyRef, edgeRoutingMeta],
  );
  const { messages, locale } = useI18n();
  const selectedNodeIdSet = useMemo(
    () => new Set(selection.nodeIds),
    [selection.nodeIds],
  );
  const selectedEdgeIdSet = useMemo(
    () => new Set(selection.edgeIds),
    [selection.edgeIds],
  );
  const selectionSummary =
    selection.nodeIds.length > 0 || selection.edgeIds.length > 0
      ? describeSelection(graph, selection, messages)
      : "";

  const bendEdgeBy = useCallback(
    (edgeId: string, direction: -1 | 1) => {
      const edge = graph.edges.find((candidate) => candidate.id === edgeId);
      if (!edge) return;
      const rendered = cyRef.current
        ? getCytoscapeElement(cyRef.current, edgeId)
        : null;
      const routing = nudgeEdgeBend(
        edge.routing,
        rendered && !rendered.empty()
          ? {
              controlPointDistancesPx: rendered.data("controlPointDistances"),
              controlPointWeights: rendered.data("controlPointWeights"),
            }
          : undefined,
        direction * BEND_STEP_PX,
      );
      if (routing) executeCommand(updateEdgeCommand(edgeId, { routing }));
    },
    [executeCommand, graph.edges],
  );
  const resetEdgeCurve = useCallback(
    (edgeId: string) =>
      executeCommand(updateEdgeCommand(edgeId, { routing: undefined })),
    [executeCommand],
  );
  const closeContextMenu = useCallback(
    () => setContextMenuTarget(null),
    [setContextMenuTarget],
  );
  const previewRangeSelectionPointerDown = useRangeSelectionPreview({
    containerRef,
    cyRef,
    enabled: mode === "select" && !inlineEdit,
    rangeSelectionFilterRef,
  });
  const forwardRangeSelectionPointerDown = useRangeSelectionPointerForwarding({
    containerRef,
    enabled: mode === "select" && !inlineEdit,
  });
  const handleRangeSelectionPointerDown = useCallback(
    (event: ReactPointerEvent<Element>) => {
      rangeSelectionFilterRef.current = rangeSelectionFilterFromModifiers(
        event,
        rangeSelectionFilter,
      );
      previewRangeSelectionPointerDown(event);
      return forwardRangeSelectionPointerDown(event);
    },
    [
      forwardRangeSelectionPointerDown,
      previewRangeSelectionPointerDown,
      rangeSelectionFilter,
    ],
  );

  return (
    <>
      {!displayReady ? (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center bg-[var(--bg)] text-sm text-[var(--muted)]"
        >
          {displayError ? (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <span>{integrityCopy[locale].renderFailed}</span>
              <Button variant="secondary" onClick={retryDisplay}>
                {integrityCopy[locale].retry}
              </Button>
            </div>
          ) : (
            integrityCopy[locale].loading
          )}
        </div>
      ) : null}
      <div
        data-canvas-ready={renderReady}
        style={{ visibility: displayReady && !covered ? "visible" : "hidden" }}
        inert={!displayReady || covered}
        className={[
          "relative h-full min-h-0 w-full overflow-hidden bg-[var(--bg)]",
          "touch-none",
          mode === "edge" || mode === "node" ? "cursor-crosshair" : "",
        ].join(" ")}
        onPointerDownCapture={(event) => releaseControlFocus(event.target)}
        onClick={closeContextMenu}
        onContextMenu={(event) => event.preventDefault()}
        onPointerLeave={edgePointer.leaveCanvas}
        onPointerMove={edgePointer.moveOnCanvas}
      >
        <div
          className={cn(
            "pointer-events-none absolute inset-0 [background-image:radial-gradient(circle,var(--grid)_1px,transparent_1.4px)] [background-size:24px_24px]",
            covered && "visible",
          )}
        />
        <div
          ref={containerRef}
          className="relative z-10 h-full w-full"
          onPointerDownCapture={(event) => {
            rangeSelectionFilterRef.current = rangeSelectionFilterFromModifiers(
              event,
              rangeSelectionFilter,
            );
            previewRangeSelectionPointerDown(event);
          }}
        />
        {displayReady && layout === "mobile" ? (
          <ZoomBadge cyRef={cyRef} zoomPercent={zoomPercent} />
        ) : null}
        {mode === "node" && !panelOpen ? (
          <NodeCreationAction
            mobile={layout === "mobile"}
            onAddNode={addNodeInView}
          />
        ) : null}
        {}
        <div role="status" aria-live="polite" className="sr-only">
          {selectionSummary}
        </div>
        {(() => {
          const selectionBar =
            mode === "select" &&
            viewState.showSelectionActionBar &&
            !panelOpen ? (
              <SelectionActionBar
                graph={graph}
                selection={selection}
                layout={barLayout}
                onSetSelectionColor={setSelectionColor}
                onReverseEdges={reverseSelectionEdges}
                onResetEdgeCurve={resetEdgeCurve}
                onEditSelectedNode={editSelectedNode}
                onEditSelectedEdge={editSelectedEdge}
                onDeleteSelection={() => deleteSelection(selection)}
              />
            ) : null;

          if (layout !== "mobile") {
            return (
              <div
                className={cn(
                  "pointer-events-none absolute right-4 bottom-4 left-[calc(var(--ge-canvas-left)+1rem)] z-40 grid items-end gap-3",
                  barLayout === "compact"
                    ? "grid-cols-[minmax(0,1fr)_auto]"
                    : "grid-cols-[1fr_auto_1fr]",
                )}
              >
                {barLayout === "desktop" ? <span /> : null}
                <div className="flex min-w-0 justify-center">
                  {selectionBar}
                </div>
                <div className="flex justify-end">
                  <ZoomControls
                    disabled={!graphHasElements}
                    minZoom={minZoom}
                    maxZoom={maxZoom}
                    zoomPercent={zoomPercent}
                    onFitView={fitView}
                    onZoom={zoomCanvas}
                    onResetZoom={resetCanvasZoom}
                  />
                </div>
              </div>
            );
          }

          return (
            <div className="pointer-events-none absolute inset-x-3 bottom-[var(--ge-mobile-controls-bottom,92px)] z-40 flex flex-col items-stretch gap-2">
              {isGraphOutOfView ? (
                <div className="flex justify-end">
                  <FitToViewButton onFitView={fitView} />
                </div>
              ) : null}
              {selectionBar}
            </div>
          );
        })()}
        <div
          ref={hitboxLayerRef}
          className="pointer-events-none absolute inset-0 z-20 will-change-transform"
        >
          {mode === "edge" ? (
            <>
              <EdgeDraftLine
                segment={viewState.draftSegment}
                hasError={viewState.edgeCandidateBlocked}
                showTargetMarker={!edgePointer.hoverNodeId}
              />
            </>
          ) : null}
          <EditFeedbackNodes
            feedbackId={editFeedback?.id ?? null}
            nodes={viewState.feedbackNodeHitboxes}
          />
          <InlineEditForm
            edit={inlineEdit}
            inputRef={inlineLabelInputRef}
            isComposingRef={inlineEditComposingRef}
            position={inlineEditPosition}
            style={inlineEditStyle}
            onCancel={inlineEditActions.onCancel}
            onCommit={inlineEditActions.onCommit}
            onValueChange={inlineEditActions.onValueChange}
          />
          {mode === "edge" ? (
            <EdgeNodeHitboxes
              nodes={nodeHitboxes}
              sourceNodeId={edgeDraft}
              onPointerEnter={edgePointer.enterNode}
              onPointerLeave={edgePointer.leaveNode}
              onConnect={drawEdgeFromNode}
              onContextMenu={openNodeContextMenu}
            />
          ) : null}
          <Activity mode={mode === "select" ? "visible" : "hidden"}>
            <div
              data-selection-hitboxes
              className="pointer-events-none absolute inset-0"
              inert={mode !== "select"}
            >
              <SelectEdgeHitboxes
                edges={edgeLabelHitboxes}
                selectedEdgeIds={selectedEdgeIdSet}
                rangeSelectionActive={rangeSelectionActive}
                weighted={graph.settings.weighted}
                onSelect={selectEdge}
                onEdit={openEdgeInlineEdit}
                getZoom={getZoom}
                onBendPreview={previewEdgeBow}
                onBendCommit={(edgeId, bend) => {
                  const result = executeCommand(
                    updateEdgeCommand(edgeId, {
                      routing: { bowPx: bend.bowPx, bowT: bend.bowT },
                    }),
                  );
                  if (result.status === "rejected") restoreEdgeRouting(edgeId);
                }}
                onBendCancel={restoreEdgeRouting}
                onRangeSelectionPointerDown={handleRangeSelectionPointerDown}
                onContextMenu={openEdgeContextMenu}
              />
              <SelectNodeHitboxes
                nodes={nodeHitboxes}
                selectedNodeIds={selectedNodeIdSet}
                rangeSelectionActive={rangeSelectionActive}
                onPointerDown={(nodeId, event) => {
                  if (event.shiftKey || event.metaKey || event.ctrlKey) {
                    return;
                  }

                  htmlNodeDrag.start(event, nodeId);
                }}
                onPointerMove={htmlNodeDrag.update}
                onPointerUp={htmlNodeDrag.finish}
                onPointerCancel={htmlNodeDrag.finish}
                onRangeSelectionPointerDown={handleRangeSelectionPointerDown}
                onClick={(node, event) => {
                  if (htmlNodeDrag.consumeSuppressedClick()) {
                    return;
                  }

                  if (event.detail >= 2 && htmlNodeDrag.canOpenInlineEdit()) {
                    openNodeLabelEdit(node.id, { x: node.x, y: node.y });
                    return;
                  }

                  selectNode(
                    node.id,
                    event.shiftKey || event.metaKey || event.ctrlKey,
                  );
                }}
                onDoubleClick={(node) => {
                  if (!htmlNodeDrag.canOpenInlineEdit()) {
                    return;
                  }

                  openNodeLabelEdit(node.id, { x: node.x, y: node.y });
                }}
                onContextMenu={openNodeContextMenu}
              />
            </div>
          </Activity>
        </div>
        {contextMenuPresence.value ? (
          <GraphContextMenu
            target={contextMenuPresence.value}
            graph={graph}
            panelState={contextMenuPresence.state}
            selection={selection}
            onClose={closeContextMenu}
            onEditNodeLabel={openNodeLabelEdit}
            onEditEdgeValue={openEdgeInlineEdit}
            onDeleteSelection={deleteSelection}
            onReverseEdges={reverseSelectionEdges}
            onResetEdgeCurve={resetEdgeCurve}
            onBendEdge={bendEdgeBy}
          />
        ) : null}
      </div>
    </>
  );
}

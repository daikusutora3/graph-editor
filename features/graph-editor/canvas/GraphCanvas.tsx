"use client";

import { integrityCopy } from "../i18n/integrity-copy";
import { Button } from "@/components/ui/controls";
import type { Core } from "cytoscape";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { cn } from "@/lib/utils";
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
import { releaseControlFocus } from "../adapters/browser/shortcut-targets";
import type { NodeId } from "../core/graph/model";
import {
  edgeDraftAtom,
  editorLayoutAtom,
  editorModeAtom,
  editorPanelOpenAtom,
  editorViewAtom,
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
import { useGraphCanvasViewportActions } from "./graph-canvas-viewport-actions";
import { useEdgeRoutingMeta } from "./use-edge-routing-meta";
import { useGraphEditingActions } from "./use-graph-editing-actions";
import { NodeCreationAction } from "../ui/chrome/NodeCreationAction";
import { describeSelection } from "./selection-actions";
import { useI18n } from "../i18n/I18nProvider";
import { useAnimatedNullableState } from "../ui/hooks/use-panel-presence";
import {
  EdgeNodeHitboxes,
  SelectNodeHitboxes,
} from "./GraphCanvasNodeHitboxes";
import { SelectEdgeHitboxes } from "./GraphCanvasEdgeHitboxes";
import {
  EdgeDraftLine,
  EditFeedbackNodes,
  InlineEditForm,
} from "./GraphCanvasOverlays";
import { ZoomBadge, GraphCanvasControls } from "./GraphCanvasControls";
import {
  useGraphCanvasApi,
  useGraphCanvasFitRequest,
} from "./GraphCanvasProvider";
import { useGraphCanvasRangeSelection } from "./graph-canvas-range-selection";
import { useCanvasEdgeBending } from "./graph-canvas-edge-bending";

export function GraphCanvas() {
  const [attempt, setAttempt] = useState(0);
  const retryDisplay = useCallback(() => setAttempt((value) => value + 1), []);
  return <GraphCanvasSession key={attempt} retryDisplay={retryDisplay} />;
}

function GraphCanvasSession({ retryDisplay }: { retryDisplay: () => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const draggingNodeIdsRef = useRef<ReadonlySet<NodeId>>(new Set());
  const suppressSelectionSyncRef = useRef(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const {
    openValue: contextMenuTarget,
    panelPresence: contextMenuPresence,
    setValue: setContextMenuTarget,
  } = useAnimatedNullableState<GraphContextMenuTarget>();

  const graph = useAtomValue(graphAtom);
  const layout = useAtomValue(editorLayoutAtom);
  const panelOpen = useAtomValue(editorPanelOpenAtom);
  const view = useAtomValue(editorViewAtom);
  // On phones the text takes the place of the canvas instead of a part of it.
  const covered = view === "tikz" && layout === "mobile";
  // Beside the text, a wide window has only as much room as a medium one.
  const barLayout =
    view === "tikz" && layout === "desktop" ? "compact" : layout;
  // With the dock open on a medium screen the color swatches need a menu.
  const selectionLayout =
    view === "tikz" && layout === "compact" ? "mobile" : barLayout;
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

  const { addNodeAtGraphPosition, addNodeInView, drawEdgeFromNode } =
    useGraphEditingActions({
      containerRef,
      cyRef,
      layout,
      mode,
      setSelection,
      edgeDraft,
      executeCommand,
      graph,
      setEdgeDraft,
      showEditFeedback,
    });

  const { hitboxPointFromPointer, selectTarget, syncContextSelection } =
    useGraphCanvasSelectionActions({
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
    selectionRef,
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
    editSelection,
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

  const rangeSelection = useGraphCanvasRangeSelection({
    containerRef,
    cyRef,
    enabled: mode === "select" && !inlineEdit,
  });
  useCytoscapeInteractionEvents({
    cyRef,
    mode,
    onPlaceNode: addNodeAtGraphPosition,
    rangeSelectionFilterRef: rangeSelection.rangeSelectionFilterRef,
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
  const {
    getZoom,
    previewEdgeBow,
    restoreEdgeRouting,
    commitEdgeBend,
    bendEdgeBy,
    resetEdgeCurve,
  } = useCanvasEdgeBending({
    cyRef,
    edges: graph.edges,
    edgeRoutingMeta,
    executeCommand,
  });
  const { messages, locale } = useI18n();
  const selectedNodeIdSet = useMemo(
    () => new Set(selection.nodeIds),
    [selection.nodeIds],
  );
  const selectedEdgeIdSet = useMemo(
    () => new Set(selection.edgeIds),
    [selection.edgeIds],
  );
  const selectionSummary = useMemo(
    () =>
      selection.nodeIds.length || selection.edgeIds.length
        ? describeSelection(graph, selection, messages)
        : "",
    [graph, selection, messages],
  );

  const closeContextMenu = useCallback(
    () => setContextMenuTarget(null),
    [setContextMenuTarget],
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
          onPointerDownCapture={rangeSelection.startOnCanvas}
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
        <div role="status" aria-live="polite" className="sr-only">
          {selectionSummary}
        </div>
        <GraphCanvasControls
          layout={barLayout}
          isGraphOutOfView={isGraphOutOfView}
          disabled={!graphHasElements}
          minZoom={minZoom}
          maxZoom={maxZoom}
          zoomPercent={zoomPercent}
          onFitView={fitView}
          onZoom={zoomCanvas}
          onResetZoom={resetCanvasZoom}
        >
          {mode === "select" &&
          viewState.showSelectionActionBar &&
          !panelOpen ? (
            <SelectionActionBar
              graph={graph}
              selection={selection}
              selectedNodeIds={selectedNodeIdSet}
              selectedEdgeIds={selectedEdgeIdSet}
              description={selectionSummary}
              layout={selectionLayout}
              onSetSelectionColor={setSelectionColor}
              onReverseEdges={reverseSelectionEdges}
              onResetEdgeCurve={resetEdgeCurve}
              onEditSelection={editSelection}
              onDeleteSelection={() => deleteSelection(selection)}
            />
          ) : null}
        </GraphCanvasControls>
        <div
          ref={hitboxLayerRef}
          className="pointer-events-none absolute inset-0 z-20 will-change-transform"
        >
          {mode === "edge" ? (
            <EdgeDraftLine
              segment={viewState.draftSegment}
              hasError={viewState.edgeCandidateBlocked}
              showTargetMarker={!edgePointer.hoverNodeId}
            />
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
                rangeSelectionActive={rangeSelection.active}
                weighted={graph.settings.weighted}
                onSelect={(edgeId, additive) =>
                  selectTarget({ kind: "edge", edgeId }, additive)
                }
                onEdit={openEdgeInlineEdit}
                getZoom={getZoom}
                onBendPreview={previewEdgeBow}
                onBendCommit={commitEdgeBend}
                onBendCancel={restoreEdgeRouting}
                onRangeSelectionPointerDown={rangeSelection.startOnHitbox}
                onContextMenu={openEdgeContextMenu}
              />
              <SelectNodeHitboxes
                nodes={nodeHitboxes}
                selectedNodeIds={selectedNodeIdSet}
                rangeSelectionActive={rangeSelection.active}
                onPointerDown={(nodeId, event) => {
                  if (event.shiftKey || event.metaKey || event.ctrlKey) {
                    return;
                  }

                  htmlNodeDrag.start(event, nodeId);
                }}
                onPointerMove={htmlNodeDrag.update}
                onPointerUp={htmlNodeDrag.finish}
                onPointerCancel={htmlNodeDrag.finish}
                onRangeSelectionPointerDown={rangeSelection.startOnHitbox}
                onClick={(node, event) => {
                  if (htmlNodeDrag.consumeSuppressedClick()) {
                    return;
                  }

                  if (event.detail >= 2 && htmlNodeDrag.canOpenInlineEdit()) {
                    openNodeLabelEdit(node.id, { x: node.x, y: node.y });
                    return;
                  }

                  selectTarget(
                    { kind: "node", nodeId: node.id },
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

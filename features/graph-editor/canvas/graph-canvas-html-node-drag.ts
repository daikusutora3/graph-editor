"use client";

import type { Core, Position } from "cytoscape";
import { getCytoscapeElement } from "../adapters/cytoscape/cytoscape-ids";
import {
  toCytoscapePosition,
  toGraphPosition,
} from "../adapters/cytoscape/cytoscape-coordinates";
import {
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from "react";
import { createMoveNodesCommand } from "../core/graph/graph-intents";
import type { EdgeId, GraphIntent, NodeId } from "../core/graph/model";
import type { EdgeRoutingMeta, EdgeRoutes } from "../core/layout/edge-routing";
import type { SelectionState } from "../core/view/types";
import { withCytoscapeBatch } from "../adapters/cytoscape/cytoscape-batch";
import { isExtraFinger } from "./graph-canvas-zoom-gestures";
import {
  type DragPreviewOptions,
  createDragPreview,
} from "./graph-canvas-drag-preview";

type DragSnapshot = Record<NodeId, Position>;
type DragPointer = Pick<PointerEvent, "pointerId" | "clientX" | "clientY">;
const NODE_DRAG_GRID_SIZE_PX = 24;
type HtmlNodeDragState = {
  captureElement: HTMLButtonElement;
  pointerId: number;
  before: DragSnapshot;
  originalRoutes: Map<EdgeId, EdgeRoutingMeta>;
  nodeIds: NodeId[];
  startClientX: number;
  startClientY: number;
  moved: boolean;
};

type UseHtmlNodeDragOptions = DragPreviewOptions & {
  cyRef: MutableRefObject<Core | null>;
  draggingNodeIdsRef: MutableRefObject<ReadonlySet<NodeId>>;
  edgeRoutingMeta: EdgeRoutes;
  executeCommand: (
    command: GraphIntent,
  ) => import("../shell/state/history-atoms").CommandResult;
  selectionRef: MutableRefObject<SelectionState>;
  setSelection: (value: SelectionState) => void;
};

export function useHtmlNodeDrag({
  cyRef,
  draggingNodeIdsRef,
  edgeRoutingMeta,
  edgeRoutingOptions,
  executeCommand,
  graph,
  acceptRoutingMeta,
  selectionRef,
  setSelection,
  updateRenderedHitboxes,
}: UseHtmlNodeDragOptions) {
  const htmlNodeDragRef = useRef<HtmlNodeDragState | null>(null);
  const lastMovedAtRef = useRef(0);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const preview = useMemo(
    () =>
      createDragPreview({
        graph,
        edgeRoutingOptions,
        acceptRoutingMeta,
        updateRenderedHitboxes,
      }),
    [graph, edgeRoutingOptions, acceptRoutingMeta, updateRenderedHitboxes],
  );
  const cleanupDragListeners = useCallback(() => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
  }, []);

  const rollback = useCallback(
    (cy: Core, state: HtmlNodeDragState) => {
      withCytoscapeBatch(cy, () => restoreDragSnapshot(cy, state));
      preview.restore(cy, state.originalRoutes);
    },
    [preview],
  );
  const cancel = useCallback(() => {
    const state = htmlNodeDragRef.current;
    const cy = cyRef.current;
    htmlNodeDragRef.current = null;
    cleanupDragListeners();
    draggingNodeIdsRef.current = new Set();
    if (state) releasePointerCapture(state);
    if (state && cy && !cy.destroyed()) rollback(cy, state);
    else preview.cancel();
  }, [cleanupDragListeners, cyRef, draggingNodeIdsRef, preview, rollback]);

  useEffect(() => cancel, [cancel]);

  const start = (
    event: ReactPointerEvent<HTMLButtonElement>,
    nodeId: NodeId,
  ) => {
    if (event.button !== 0 || isExtraFinger(event)) {
      return;
    }

    const cy = cyRef.current;

    if (!cy) {
      return;
    }

    cancel();
    const previousSelection = selectionRef.current;

    const selectedNodeIds = previousSelection.nodeIds.includes(nodeId)
      ? previousSelection.nodeIds
      : [nodeId];
    const before = readDragPositions(cy, selectedNodeIds, false);

    if (Object.keys(before).length === 0) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    htmlNodeDragRef.current = {
      captureElement: event.currentTarget,
      pointerId: event.pointerId,
      before,
      nodeIds: selectedNodeIds,
      originalRoutes: new Map(edgeRoutingMeta),
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    draggingNodeIdsRef.current = new Set(selectedNodeIds);
    preview.begin(edgeRoutingMeta, draggingNodeIdsRef.current);
    dragCleanupRef.current = listenForDragEnd(event.pointerId, {
      onCancel: cancel,
      onFinish: finishDrag,
      onPinch: () => {
        cancel();
        setSelection(previousSelection);
      },
    });

    setSelection({ nodeIds: selectedNodeIds, edgeIds: [] });
  };

  function updateDragPosition(cy: Core, event: DragPointer) {
    const state = htmlNodeDragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    const renderedDx = event.clientX - state.startClientX;
    const renderedDy = event.clientY - state.startClientY;
    const zoom = cy.zoom();
    const dx = renderedDx / zoom;
    const dy = renderedDy / zoom;

    if (Math.abs(renderedDx) > 2 || Math.abs(renderedDy) > 2) {
      state.moved = true;
    }

    let positionsChanged = false;
    withCytoscapeBatch(cy, () => {
      state.nodeIds.forEach((id) => {
        const startPosition = state.before[id];

        if (!startPosition) {
          return;
        }

        const node = getCytoscapeElement(cy, id);

        if (node.empty() || !node.isNode()) {
          return;
        }

        const nextGraphPosition = resolveDragPosition(
          {
            x: startPosition.x + dx,
            y: startPosition.y + dy,
          },
          graph.settings.snapToGrid,
        );
        const nextPosition = toCytoscapePosition(cy, nextGraphPosition);
        const currentPosition = node.position();
        if (
          currentPosition.x !== nextPosition.x ||
          currentPosition.y !== nextPosition.y
        ) {
          positionsChanged = true;
          node.position(nextPosition);
        }
      });
    });
    if (positionsChanged) preview.schedule(cy);
    return state;
  }

  const update = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const cy = cyRef.current;
    if (cy && updateDragPosition(cy, event)) event.preventDefault();
  };

  function finishDrag(event: DragPointer) {
    const cy = cyRef.current;
    if (!cy) return;
    const state = updateDragPosition(cy, event);
    if (!state) return;
    htmlNodeDragRef.current = null;
    cleanupDragListeners();
    releasePointerCapture(state);

    if (!state.moved) {
      draggingNodeIdsRef.current = new Set();
      rollback(cy, state);
      return;
    }
    suppressClickRef.current = true;
    lastMovedAtRef.current = Date.now();

    preview.flush(cy);
    draggingNodeIdsRef.current = new Set();
    const after = readDragPositions(
      cy,
      state.nodeIds,
      graph.settings.snapToGrid,
    );

    if (Object.keys(after).length === 0) {
      return;
    }

    const result = executeCommand(createMoveNodesCommand("Move node", after));
    if (result.status !== "applied") {
      rollback(cy, state);
      return;
    }
    setSelection({ nodeIds: Object.keys(after) as NodeId[], edgeIds: [] });
  }

  const finish = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.type === "pointercancel") {
      cancel();
      return;
    }
    finishDrag(event);
  };

  const consumeSuppressedClick = () => {
    if (!suppressClickRef.current) {
      return false;
    }

    suppressClickRef.current = false;
    return true;
  };

  const canOpenInlineEdit = () => Date.now() - lastMovedAtRef.current >= 250;

  return {
    canOpenInlineEdit,
    consumeSuppressedClick,
    cancel,
    finish,
    start,
    update,
  };
}

export function snapPositionToNodeDragGrid(position: Position): Position {
  return {
    x: Math.round(position.x / NODE_DRAG_GRID_SIZE_PX) * NODE_DRAG_GRID_SIZE_PX,
    y: Math.round(position.y / NODE_DRAG_GRID_SIZE_PX) * NODE_DRAG_GRID_SIZE_PX,
  };
}

function resolveDragPosition(
  position: Position,
  snapToGrid: boolean,
): Position {
  return snapToGrid ? snapPositionToNodeDragGrid(position) : position;
}

function readDragPositions(
  cy: Core,
  nodeIds: NodeId[],
  snapToGrid: boolean,
): DragSnapshot {
  const positions = new Map<NodeId, Position>();
  for (const id of nodeIds) {
    const node = getCytoscapeElement(cy, id);
    if (node.empty() || !node.isNode()) continue;
    positions.set(
      id,
      resolveDragPosition(toGraphPosition(cy, node.position()), snapToGrid),
    );
  }
  return Object.fromEntries(positions);
}

function listenForDragEnd(
  pointerId: number,
  handlers: {
    onCancel: () => void;
    onFinish: (event: DragPointer) => void;
    onPinch: () => void;
  },
) {
  const pinchWithOtherPointer = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) handlers.onPinch();
  };

  window.addEventListener("pointerup", handlers.onFinish, true);
  window.addEventListener("pointercancel", handlers.onCancel, true);
  window.addEventListener("blur", handlers.onCancel);
  window.addEventListener("pointerdown", pinchWithOtherPointer, true);

  return () => {
    window.removeEventListener("pointerdown", pinchWithOtherPointer, true);
    window.removeEventListener("pointerup", handlers.onFinish, true);
    window.removeEventListener("pointercancel", handlers.onCancel, true);
    window.removeEventListener("blur", handlers.onCancel);
  };
}

function releasePointerCapture(state: HtmlNodeDragState) {
  try {
    if (state.captureElement.hasPointerCapture(state.pointerId)) {
      state.captureElement.releasePointerCapture(state.pointerId);
    }
  } catch {}
}

function restoreDragSnapshot(cy: Core, state: HtmlNodeDragState) {
  state.nodeIds.forEach((id) => {
    const startPosition = state.before[id];
    const node = getCytoscapeElement(cy, id);

    if (!startPosition || node.empty() || !node.isNode()) {
      return;
    }

    node.position(toCytoscapePosition(cy, startPosition));
  });
}

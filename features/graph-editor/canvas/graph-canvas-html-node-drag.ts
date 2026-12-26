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
import type { EdgeRoutingMeta } from "../core/layout/edge-routing";
import type { SelectionState } from "../shell/state/editor-state";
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
type AtomSetter<T> = (value: T | ((current: T) => T)) => void;

type UseHtmlNodeDragOptions = DragPreviewOptions & {
  cyRef: MutableRefObject<Core | null>;
  draggingNodeIdsRef: MutableRefObject<ReadonlySet<NodeId>>;
  edgeRoutingMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  executeCommand: (
    command: GraphIntent,
  ) => import("../shell/state/history-atoms").CommandResult;
  selectionRef: MutableRefObject<SelectionState>;
  setSelection: AtomSetter<SelectionState>;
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

    const selectedNodeIds = selectionRef.current.nodeIds.includes(nodeId)
      ? selectionRef.current.nodeIds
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

  const updateDragPosition = useCallback(
    (event: DragPointer) => {
      const state = htmlNodeDragRef.current;
      const cy = cyRef.current;

      if (!state || !cy || state.pointerId !== event.pointerId) {
        return false;
      }

      const renderedDx = event.clientX - state.startClientX;
      const renderedDy = event.clientY - state.startClientY;
      const dx = renderedDx / cy.zoom();
      const dy = renderedDy / cy.zoom();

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
      return true;
    },
    [cyRef, graph.settings.snapToGrid, preview],
  );

  const update = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (updateDragPosition(event)) event.preventDefault();
  };

  const finishDrag = useCallback(
    (event: DragPointer) => {
      const state = htmlNodeDragRef.current;
      const cy = cyRef.current;

      if (!state || !cy || state.pointerId !== event.pointerId) {
        return;
      }

      updateDragPosition(event);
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
    },
    [
      cleanupDragListeners,
      cyRef,
      draggingNodeIdsRef,
      executeCommand,
      preview,
      rollback,
      graph.settings.snapToGrid,
      setSelection,
      updateDragPosition,
    ],
  );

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
  const finishIfCurrentPointer = (event: PointerEvent) => {
    if (event.pointerId === pointerId) {
      handlers.onFinish(event);
    }
  };

  const cancel = () => handlers.onCancel();
  const pinchWithOtherPointer = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) handlers.onPinch();
  };

  window.addEventListener("pointerup", finishIfCurrentPointer, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("blur", cancel);
  window.addEventListener("pointerdown", pinchWithOtherPointer, true);

  return () => {
    window.removeEventListener("pointerdown", pinchWithOtherPointer, true);
    window.removeEventListener("pointerup", finishIfCurrentPointer, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("blur", cancel);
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

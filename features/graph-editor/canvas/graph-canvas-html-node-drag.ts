"use client";

import type { Core, Position } from "cytoscape";
import { getCytoscapeElement } from "../adapters/cytoscape/cytoscape-ids";
import {
  toCytoscapePosition,
  toGraphPosition,
} from "../adapters/cytoscape/cytoscape-coordinates";
import type {
  MutableRefObject,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useCallback, useEffect, useRef } from "react";
import { computeRoutingInWorker } from "../compute/worker-client";
import { withMeasuredNodeGeometry } from "../adapters/browser/node-geometry";

import { createMoveNodesCommand } from "../core/graph/graph-intents";
import type {
  EdgeId,
  GraphIntent,
  GraphModel,
  NodeId,
} from "../core/graph/model";
import type {
  EdgeRoutingMeta,
  EdgeRoutingOptions,
} from "../core/layout/edge-routing";
import type { SelectionState } from "../shell/state/editor-state";

import {
  createCytoscapeRoutingTask,
  applyCytoscapeRoutingMeta,
} from "../adapters/cytoscape/cytoscape-adapter";
import { withCytoscapeBatch } from "../adapters/cytoscape/cytoscape-batch";
import { refreshCytoscapeGeometry } from "../adapters/cytoscape/graph-canvas-geometry-refresh";
import { isExtraFinger } from "./graph-canvas-zoom-gestures";

type DragSnapshot = Record<NodeId, Position>;
type DragPointer = Pick<PointerEvent, "pointerId" | "clientX" | "clientY">;
const NODE_DRAG_GRID_SIZE_PX = 24;
const INTERACTIVE_EDGE_ROUTING_INTERVAL_MS = 80;

const MAX_INTERACTIVE_EDGE_ROUTING_INTERVAL_MS = 400;

type HtmlNodeDragState = {
  captureElement: HTMLButtonElement;
  pointerId: number;
  before: DragSnapshot;
  nodeIds: NodeId[];
  startClientX: number;
  startClientY: number;
  moved: boolean;
};
type AtomSetter<T> = (value: T | ((current: T) => T)) => void;

type UseHtmlNodeDragOptions = {
  cyRef: MutableRefObject<Core | null>;
  draggingNodeIdsRef: MutableRefObject<ReadonlySet<NodeId>>;
  edgeRoutingMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  edgeRoutingOptions: EdgeRoutingOptions;
  executeCommand: (
    command: GraphIntent,
  ) => import("../shell/state/history-atoms").CommandResult;
  acceptRoutingMeta: (
    model: GraphModel,
    meta: Map<EdgeId, EdgeRoutingMeta>,
  ) => void;
  graph: GraphModel;
  selectionRef: MutableRefObject<SelectionState>;
  setSelection: AtomSetter<SelectionState>;
  updateRenderedHitboxes: (cy: Core) => void;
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
  const routingFrameRef = useRef<number | null>(null);
  const routingRequestRef = useRef(0);
  const dragComputeControllerRef = useRef<AbortController | null>(null);
  const routingActiveRef = useRef(false);
  const dragPositionRevisionRef = useRef(0);
  const dragRoutingPendingRef = useRef(false);
  const dragFrameRef = useRef<number | null>(null);
  const dragRoutingTimerRef = useRef<number | null>(null);
  const lastDragRoutingAtRef = useRef(0);
  const lastDragRoutingCostRef = useRef(0);
  const postRoutingHitboxFrameRef = useRef<number | null>(null);
  const lastMovedAtRef = useRef(0);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const originalRoutesRef = useRef<Map<EdgeId, EdgeRoutingMeta>>(new Map());
  const restoreRoutes = useCallback(
    (cy: Core) => {
      const routes = originalRoutesRef.current;
      refreshCytoscapeGeometry(
        withCytoscapeBatch(cy, () => applyCytoscapeRoutingMeta(cy, routes)),
      );
      acceptRoutingMeta(graph, routes);
      updateRenderedHitboxes(cy);
    },
    [acceptRoutingMeta, graph, updateRenderedHitboxes],
  );
  const dragRoutingBaselineRef = useRef<ReadonlyMap<EdgeId, EdgeRoutingMeta>>(
    new Map(),
  );

  const cancelScheduledDragFrame = useCallback(() => {
    dragComputeControllerRef.current?.abort();
    routingRequestRef.current++;
    routingActiveRef.current = false;
    dragRoutingPendingRef.current = false;
    if (routingFrameRef.current !== null) {
      cancelAnimationFrame(routingFrameRef.current);
      routingFrameRef.current = null;
    }
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      dragFrameRef.current = null;
    }

    if (dragRoutingTimerRef.current !== null) {
      window.clearTimeout(dragRoutingTimerRef.current);
      dragRoutingTimerRef.current = null;
    }
  }, []);

  const cancelScheduledPostRoutingHitboxes = useCallback(() => {
    if (postRoutingHitboxFrameRef.current === null) {
      return;
    }

    window.cancelAnimationFrame(postRoutingHitboxFrameRef.current);
    postRoutingHitboxFrameRef.current = null;
  }, []);

  const cleanupDragListeners = useCallback(() => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
  }, []);

  const schedulePostRoutingHitboxes = useCallback(
    (cy: Core) => {
      if (postRoutingHitboxFrameRef.current !== null) {
        return;
      }

      postRoutingHitboxFrameRef.current = window.requestAnimationFrame(() => {
        postRoutingHitboxFrameRef.current = null;

        if (!cy.destroyed()) {
          updateRenderedHitboxes(cy);
        }
      });
    },
    [updateRenderedHitboxes],
  );

  const syncDragPreview = useCallback(
    function syncDragPreview(cy: Core, forceRouting = false) {
      if (cy.destroyed()) {
        return;
      }

      if (edgeRoutingOptions.mode === "quality") {
        dragRoutingPendingRef.current = true;
        const now = performance.now();
        const elapsed = now - lastDragRoutingAtRef.current;

        const interval = Math.min(
          MAX_INTERACTIVE_EDGE_ROUTING_INTERVAL_MS,
          Math.max(
            INTERACTIVE_EDGE_ROUTING_INTERVAL_MS,
            lastDragRoutingCostRef.current * 3,
          ),
        );

        if (routingActiveRef.current) {
        } else if (forceRouting || elapsed >= interval) {
          if (dragRoutingTimerRef.current !== null) {
            window.clearTimeout(dragRoutingTimerRef.current);
            dragRoutingTimerRef.current = null;
          }

          const request = ++routingRequestRef.current;
          const positionRevision = dragPositionRevisionRef.current;
          routingActiveRef.current = true;
          const positioned = {
            ...graph,
            nodes: graph.nodes.map((node) => {
              const position = toGraphPosition(
                cy,
                getCytoscapeElement(cy, node.id).position(),
              );
              return { ...node, x: position.x, y: position.y };
            }),
          };
          const task = createCytoscapeRoutingTask(
            cy,
            graph,
            edgeRoutingOptions,
            {
              movedNodeIds: new Set(draggingNodeIdsRef.current),
              previousMeta: dragRoutingBaselineRef.current,
            },
          );
          let routingCost = 0;
          const finishRouting = (meta: Map<EdgeId, EdgeRoutingMeta>) => {
            routingActiveRef.current = false;
            lastDragRoutingCostRef.current = routingCost;
            dragRoutingBaselineRef.current = meta;
            if (positionRevision === dragPositionRevisionRef.current) {
              dragRoutingPendingRef.current = false;
              refreshCytoscapeGeometry(
                withCytoscapeBatch(cy, () =>
                  applyCytoscapeRoutingMeta(cy, meta),
                ),
              );
              acceptRoutingMeta(positioned, meta);
              schedulePostRoutingHitboxes(cy);
            } else if (dragRoutingPendingRef.current) {
              const nextInterval = Math.min(
                MAX_INTERACTIVE_EDGE_ROUTING_INTERVAL_MS,
                Math.max(INTERACTIVE_EDGE_ROUTING_INTERVAL_MS, routingCost * 3),
              );
              dragRoutingTimerRef.current = window.setTimeout(
                () => {
                  dragRoutingTimerRef.current = null;
                  syncDragPreview(cy, true);
                },
                Math.max(0, nextInterval - (performance.now() - now)),
              );
            }
          };
          const advance = () => {
            routingFrameRef.current = null;
            if (cy.destroyed() || request !== routingRequestRef.current) return;
            const start = performance.now();
            let step = task.next();
            while (!step.done && performance.now() - start < 4)
              step = task.next();
            routingCost += performance.now() - start;
            if (step.done) {
              finishRouting(step.value);
            } else routingFrameRef.current = requestAnimationFrame(advance);
          };
          lastDragRoutingAtRef.current = now;
          dragComputeControllerRef.current?.abort();
          const controller = new AbortController();
          dragComputeControllerRef.current = controller;
          const started = performance.now();
          void computeRoutingInWorker(
            withMeasuredNodeGeometry(positioned),
            {
              ...edgeRoutingOptions,
              previousMeta: dragRoutingBaselineRef.current,
            },
            controller.signal,
            {
              movedNodeIds: new Set(draggingNodeIdsRef.current),
              previousNodes: withMeasuredNodeGeometry({
                ...graph,
                nodes: graph.nodes.filter((node) =>
                  draggingNodeIdsRef.current.has(node.id),
                ),
              }).nodes,
            },
          ).then((meta) => {
            if (
              cy.destroyed() ||
              controller.signal.aborted ||
              request !== routingRequestRef.current
            )
              return;
            if (meta) {
              routingCost = performance.now() - started;
              finishRouting(meta);
            } else advance();
          });
        } else if (dragRoutingTimerRef.current === null) {
          dragRoutingTimerRef.current = window.setTimeout(() => {
            dragRoutingTimerRef.current = null;
            syncDragPreview(cy, true);
          }, interval - elapsed);
        }
      }

      schedulePostRoutingHitboxes(cy);
    },

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acceptRoutingMeta, edgeRoutingOptions, graph, schedulePostRoutingHitboxes],
  );

  const flushDragPreview = useCallback(
    (cy: Core) => {
      cancelScheduledDragFrame();
      syncDragPreview(cy, true);
    },
    [cancelScheduledDragFrame, syncDragPreview],
  );

  const scheduleDragPreview = useCallback(
    (cy: Core) => {
      if (dragFrameRef.current !== null) {
        return;
      }

      dragFrameRef.current = window.requestAnimationFrame(() => {
        dragFrameRef.current = null;
        syncDragPreview(cy);
      });
    },
    [syncDragPreview],
  );

  const cancel = useCallback(() => {
    const state = htmlNodeDragRef.current;
    const cy = cyRef.current;

    htmlNodeDragRef.current = null;
    cleanupDragListeners();
    cancelScheduledDragFrame();
    cancelScheduledPostRoutingHitboxes();
    lastDragRoutingAtRef.current = 0;

    if (!state || !cy || cy.destroyed()) {
      draggingNodeIdsRef.current = new Set();
      dragRoutingBaselineRef.current = new Map();
      return;
    }

    releasePointerCapture(state);
    withCytoscapeBatch(cy, () => {
      restoreDragSnapshot(cy, state);
    });
    restoreRoutes(cy);
    draggingNodeIdsRef.current = new Set();
    dragRoutingBaselineRef.current = new Map();
  }, [
    cancelScheduledDragFrame,
    cancelScheduledPostRoutingHitboxes,
    cleanupDragListeners,
    cyRef,
    draggingNodeIdsRef,
    restoreRoutes,
  ]);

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
    dragRoutingBaselineRef.current = edgeRoutingMeta;
    originalRoutesRef.current = new Map(edgeRoutingMeta);
    lastDragRoutingAtRef.current = 0;

    const selectedNodeIds = selectionRef.current.nodeIds.includes(nodeId)
      ? selectionRef.current.nodeIds
      : [nodeId];
    const before = Object.fromEntries(
      selectedNodeIds
        .map((id) => {
          const node = getCytoscapeElement(cy, id);

          if (node.empty() || !node.isNode()) {
            return null;
          }

          return [id, toGraphPosition(cy, node.position())] as const;
        })
        .filter((entry): entry is readonly [NodeId, Position] =>
          Boolean(entry),
        ),
    );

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
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    draggingNodeIdsRef.current = new Set(selectedNodeIds);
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
      if (positionsChanged) {
        dragPositionRevisionRef.current++;
        scheduleDragPreview(cy);
      }
      return true;
    },
    [cyRef, graph.settings.snapToGrid, scheduleDragPreview],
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
        cancelScheduledDragFrame();
        withCytoscapeBatch(cy, () => {
          restoreDragSnapshot(cy, state);
        });
        restoreRoutes(cy);
        draggingNodeIdsRef.current = new Set();
        dragRoutingBaselineRef.current = new Map();
        return;
      }

      suppressClickRef.current = true;
      lastMovedAtRef.current = Date.now();
      flushDragPreview(cy);
      draggingNodeIdsRef.current = new Set();
      dragRoutingBaselineRef.current = new Map();
      const after = Object.fromEntries(
        state.nodeIds
          .map((id) => {
            const node = getCytoscapeElement(cy, id);

            if (node.empty() || !node.isNode()) {
              return null;
            }

            return [
              id,
              resolveDragPosition(
                toGraphPosition(cy, node.position()),
                graph.settings.snapToGrid,
              ),
            ] as const;
          })
          .filter((entry): entry is readonly [NodeId, Position] =>
            Boolean(entry),
          ),
      );

      if (Object.keys(after).length === 0) {
        return;
      }

      const result = executeCommand(createMoveNodesCommand("Move node", after));
      if (result.status !== "applied") {
        cancelScheduledDragFrame();
        withCytoscapeBatch(cy, () => restoreDragSnapshot(cy, state));
        restoreRoutes(cy);
        return;
      }
      setSelection({ nodeIds: Object.keys(after) as NodeId[], edgeIds: [] });
    },
    [
      cancelScheduledDragFrame,
      cleanupDragListeners,
      cyRef,
      draggingNodeIdsRef,
      executeCommand,
      flushDragPreview,
      graph.settings.snapToGrid,
      restoreRoutes,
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

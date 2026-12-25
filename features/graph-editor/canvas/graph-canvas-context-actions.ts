"use client";

import type { RefObject } from "react";
import { useCallback } from "react";

import { reverseEdgesCommand } from "../core/graph/graph-intents";
import { selectionColorCommand } from "./selection-color-actions";
import type { EdgeId, GraphColor, GraphIntent } from "../core/graph/model";
import type { SelectionState } from "../shell/state/editor-state";

import type {
  GraphContextMenuTarget,
  RenderedPoint,
  SyncContextSelectionTarget,
} from "./graph-canvas-types";
import {
  EDGE_LABEL_HITBOX_HEIGHT,
  edgeLabelHitboxWidth,
  nodeHitAreaSize,
  type EdgeLabelHitbox,
  type NodeHitbox,
} from "../adapters/cytoscape/graph-canvas-hitboxes";

type UseGraphCanvasContextActionsOptions = {
  cancelInlineEdit: () => void;
  executeCommand: (command: GraphIntent) => void;
  hitboxLayerRef: RefObject<HTMLElement | null>;
  setContextMenuTarget: (target: GraphContextMenuTarget | null) => void;
  syncContextSelection: (target: SyncContextSelectionTarget) => void;
};

export function useGraphCanvasContextActions({
  cancelInlineEdit,
  executeCommand,
  hitboxLayerRef,
  setContextMenuTarget,
  syncContextSelection,
}: UseGraphCanvasContextActionsOptions) {
  const openNodeContextMenu = useCallback(
    (node: NodeHitbox) => {
      cancelInlineEdit();
      syncContextSelection({ kind: "node", nodeId: node.id });
      setContextMenuTarget({
        anchorRect: canvasRect(
          node,
          nodeHitAreaSize(node, "select"),
          hitboxLayerRef.current,
        ),
        kind: "node",
        nodeId: node.id,
        x: node.x,
        y: node.y,
      });
    },
    [
      cancelInlineEdit,
      hitboxLayerRef,
      setContextMenuTarget,
      syncContextSelection,
    ],
  );

  const openEdgeContextMenu = useCallback(
    (edge: EdgeLabelHitbox) => {
      cancelInlineEdit();
      syncContextSelection({ kind: "edge", edgeId: edge.id });
      setContextMenuTarget({
        anchorRect: canvasRect(
          edge,
          {
            width: edge.labelWidth ?? edgeLabelHitboxWidth(edge.label),
            height: edge.labelHeight ?? EDGE_LABEL_HITBOX_HEIGHT,
          },
          hitboxLayerRef.current,
        ),
        kind: "edge",
        edgeId: edge.id,
        x: edge.x,
        y: edge.y,
      });
    },
    [
      cancelInlineEdit,
      hitboxLayerRef,
      setContextMenuTarget,
      syncContextSelection,
    ],
  );

  const reverseSelectionEdges = useCallback(
    (edgeIds: EdgeId[]) => {
      executeCommand(reverseEdgesCommand(edgeIds));
    },
    [executeCommand],
  );

  const setSelectionColor = useCallback(
    (
      selection: SelectionState,
      kind: "node" | "edge" | "mixed",
      color: GraphColor,
    ) => {
      executeCommand(selectionColorCommand(selection, kind, color));
    },
    [executeCommand],
  );

  return {
    openEdgeContextMenu,
    openNodeContextMenu,
    reverseSelectionEdges,
    setSelectionColor,
  };
}

/** The layer moves with the view while panning; its hitboxes are re-read later. */
function canvasRect(
  center: RenderedPoint,
  size: { width: number; height: number },
  layer: HTMLElement | null,
) {
  const canvas = layer?.parentElement?.getBoundingClientRect();
  const moved = layer?.getBoundingClientRect();
  return {
    ...size,
    left:
      center.x -
      size.width / 2 +
      (canvas && moved ? moved.left - canvas.left : 0),
    top:
      center.y -
      size.height / 2 +
      (canvas && moved ? moved.top - canvas.top : 0),
  };
}

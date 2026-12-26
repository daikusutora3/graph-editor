import type { EdgeId, NodeId } from "../core/graph/model";
export type { InlineEditTarget } from "../core/graph/inline-edit-commit";
export type {
  GraphCanvasExportOptions,
  RenderedPoint,
} from "../core/view/types";

export type CanvasPointer = {
  clientX: number;
  clientY: number;
};

export type ContextMenuAnchorRect = {
  height: number;
  left: number;
  top: number;
  width: number;
};

export type SyncContextSelectionTarget =
  { kind: "node"; nodeId: NodeId } | { kind: "edge"; edgeId: EdgeId };

export type GraphContextMenuTarget = SyncContextSelectionTarget & {
  /** The item on the canvas, which the menu opens next to. */
  anchorRect: ContextMenuAnchorRect;
  /** Center of the item in the hitbox layer, where its label is edited. */
  x: number;
  y: number;
};

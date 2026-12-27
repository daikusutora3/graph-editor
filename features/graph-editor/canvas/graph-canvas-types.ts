import type { SelectionTarget } from "../core/view/types";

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

export type GraphContextMenuTarget = SelectionTarget & {
  /** The item on the canvas, which the menu opens next to. */
  anchorRect: ContextMenuAnchorRect;
  /** Center of the item in the hitbox layer, where its label is edited. */
  x: number;
  y: number;
};

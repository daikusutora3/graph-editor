import type { EditorChromeInsets } from "../adapters/browser/editor-chrome-insets";

import type { ContextMenuAnchorRect } from "./graph-canvas-types";
import type { RenderedPoint } from "../core/view/types";

type Size = { width: number; height: number };

const GAP = 8;
const EDGE_PADDING = 8;

/**
 * Puts the menu beside the item it belongs to, or below or above it on narrow
 * screens, so the item stays visible. The menu avoids toolbars and an open
 * panel wherever it fits between them.
 */
export function contextMenuPosition(
  anchor: ContextMenuAnchorRect,
  menu: Size,
  canvas: Size,
  insets: EditorChromeInsets,
): RenderedPoint {
  const horizontal = freeRange(
    menu.width,
    canvas.width,
    insets.left,
    insets.right,
  );
  const vertical = freeRange(
    menu.height,
    canvas.height,
    insets.top,
    insets.bottom,
  );
  const beside = [
    anchor.left + anchor.width + GAP,
    anchor.left - GAP - menu.width,
  ].find((left) => fits(left, horizontal));

  if (beside !== undefined) {
    return { x: beside, y: clamp(anchor.top, vertical) };
  }

  const below = anchor.top + anchor.height + GAP;
  const above = anchor.top - GAP - menu.height;
  return {
    x: clamp(anchor.left + (anchor.width - menu.width) / 2, horizontal),
    y: clamp(
      !fits(below, vertical) && fits(above, vertical) ? above : below,
      vertical,
    ),
  };
}

type Range = { min: number; max: number };

/** Where the menu may start on one axis. */
function freeRange(size: number, total: number, start = 0, end = 0): Range {
  const min = start + EDGE_PADDING;
  const max = total - end - EDGE_PADDING - size;
  return max >= min
    ? { min, max }
    : { min: EDGE_PADDING, max: total - EDGE_PADDING - size };
}

function fits(value: number, { min, max }: Range) {
  return value >= min && value <= max;
}

function clamp(value: number, { min, max }: Range) {
  return Math.max(min, Math.min(value, max));
}

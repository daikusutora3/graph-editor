type Rect = { top: number; bottom: number; height: number };
type AreaRect = Rect & { left: number; right: number; width: number };

export type EditorChromeInsets = {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
  /** Set when an open panel narrowed the area. */
  besidePanel?: boolean;
};

/** Below this, a graph fitted beside a panel would be too small to read. */
const MIN_FIT_SPAN = 280;
const OPEN_PANEL =
  "[data-editor-panel][data-panel-state='open']:not([aria-modal])";
/** The TikZ text beside the canvas, which narrows it for as long as it is open. */
const DOCK = "[data-editor-dock]";
const FLOATING_TABS = "[data-editor-view-bar]:not([data-editor-chrome-top] *)";

export function measureEditorChromeInsets(
  viewport: Rect,
  top?: Rect,
  bottom?: Rect,
) {
  return {
    top: top?.height
      ? Math.max(0, Math.min(viewport.height, top.bottom - viewport.top))
      : 0,
    bottom: bottom?.height
      ? Math.max(0, Math.min(viewport.height, viewport.bottom - bottom.top))
      : 0,
  };
}

/**
 * The largest area an open panel leaves free: left of it, right of it, or
 * below it. Returns null when none of them can show a readable graph.
 */
export function measureInsetsBesidePanel(
  viewport: AreaRect,
  panel: AreaRect,
  { top, bottom, left = 0 }: { top: number; bottom: number; left?: number },
): EditorChromeInsets | null {
  const areas = [
    { top, bottom, left, right: viewport.right - panel.left },
    {
      top,
      bottom,
      left: Math.max(left, panel.right - viewport.left),
      right: 0,
    },
    { top: panel.bottom - viewport.top, bottom, left, right: 0 },
  ].map((insets) => ({
    insets,
    width: viewport.width - insets.left - insets.right,
    height: viewport.height - insets.top - insets.bottom,
  }));
  const largest = areas
    .filter(({ width, height }) => Math.min(width, height) >= MIN_FIT_SPAN)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return largest ? { ...largest.insets, besidePanel: true } : null;
}

/** Whether the open panel would cover a fitted graph with no room beside it. */
export function openPanelCoversGraph() {
  const viewport = document.querySelector<HTMLElement>("[data-canvas-ready]");
  if (!viewport?.closest("[data-layout]")?.querySelector(OPEN_PANEL))
    return false;
  return !readEditorChromeInsets(viewport, { includeCanvasControls: true })
    .besidePanel;
}

/**
 * While the on-screen keyboard is open, returns where on the canvas a label is
 * being typed, if anywhere. Returns null without a keyboard.
 */
export function readTypedLabelAboveKeyboard(viewport: HTMLElement) {
  if (!viewport.closest("[data-keyboard-open='true']")) return null;
  const label = viewport
    .closest("[data-canvas-ready]")
    ?.querySelector(".ge-inline-edit-form")
    ?.getBoundingClientRect();
  if (!label) return { bounds: null };
  const { left, top } = viewport.getBoundingClientRect();
  return {
    bounds: {
      x1: label.left - left,
      y1: label.top - top,
      x2: label.right - left,
      y2: label.bottom - top,
    },
  };
}

/**
 * Where on the canvas the view tabs float, if they do. They only take up a
 * corner, so that a graph may well fit next to them.
 */
export function readFloatingTabs(viewport: HTMLElement) {
  const root = viewport.closest("[data-layout]");
  const tabs = root?.querySelector(FLOATING_TABS)?.getBoundingClientRect();
  if (!tabs || root?.querySelector(DOCK)) return null;
  const { left, top } = viewport.getBoundingClientRect();
  return {
    x1: tabs.left - left,
    y1: tabs.top - top,
    x2: tabs.right - left,
    y2: tabs.bottom - top,
  };
}

export function readEditorChromeInsets(
  viewport: HTMLElement,
  { includeCanvasControls = false } = {},
): EditorChromeInsets {
  const root = viewport.closest("[data-layout]");
  const rect = viewport.getBoundingClientRect();
  const dock = root?.querySelector<HTMLElement>(DOCK)?.getBoundingClientRect();
  const insets: EditorChromeInsets = {
    ...measureEditorChromeInsets(
      rect,
      root
        ?.querySelector<HTMLElement>("[data-editor-chrome-top]")
        ?.getBoundingClientRect(),
      root
        ?.querySelector<HTMLElement>("[data-editor-chrome-bottom]")
        ?.getBoundingClientRect(),
    ),
    ...(dock?.width ? { left: Math.max(0, dock.right - rect.left) } : {}),
  };
  if (includeCanvasControls) {
    for (const selector of [
      // Only reserve space while the keyboard-revealed action is showing.
      "[data-node-creation-action][data-visible]",
      "[data-canvas-zoom-controls]",
    ]) {
      const controls = root
        ?.querySelector<HTMLElement>(selector)
        ?.getBoundingClientRect();
      insets.bottom = Math.max(
        insets.bottom,
        measureEditorChromeInsets(rect, undefined, controls).bottom,
      );
    }
    const panel = root
      ?.querySelector<HTMLElement>(OPEN_PANEL)
      ?.getBoundingClientRect();
    if (panel) return measureInsetsBesidePanel(rect, panel, insets) ?? insets;
  }
  return insets;
}

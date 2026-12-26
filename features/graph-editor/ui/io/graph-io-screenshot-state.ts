import type { ThemeMode } from "@/lib/theme";
import type {
  PngExportBackground,
  PngExportScope,
  ScreenshotPreview,
} from "./graph-io-types";
import {
  DEFAULT_LONG_EDGE_PX,
  DEFAULT_PADDING_PX,
  MAX_LONG_EDGE_PX,
  MAX_PADDING_PX,
  MIN_LONG_EDGE_PX,
  MIN_PADDING_PX,
} from "./graph-io-types";

export type ScreenshotPreviewInput = {
  background: PngExportBackground;
  canvasHeightPx?: number;
  canvasWidthPx?: number;
  graphRevision: number;
  longEdgePx: number;
  paddingPx: number;
  scope: PngExportScope;
  theme: ThemeMode;
  viewportSignature?: string;
  exportScaleSignature?: string;
};

export function createEmptyScreenshotPreview(): ScreenshotPreview {
  return {
    height: null,
    inputKey: null,
    state: "empty",
    url: "",
    width: null,
  };
}

export function makeScreenshotInputKey({
  background,
  canvasHeightPx,
  canvasWidthPx,
  graphRevision,
  longEdgePx,
  paddingPx,
  scope,
  theme,
  viewportSignature,
  exportScaleSignature,
}: ScreenshotPreviewInput) {
  return JSON.stringify({
    background,
    canvasHeightPx,
    canvasWidthPx,
    graphRevision,
    longEdgePx,
    paddingPx,
    scope,
    theme,

    viewportSignature: scope === "viewport" ? viewportSignature : undefined,
    exportScaleSignature:
      scope === "natural" || scope === "natural-fixed"
        ? exportScaleSignature
        : undefined,
  });
}

export function clampLongEdgePx(value: number) {
  if (!Number.isFinite(value)) {
    return DEFAULT_LONG_EDGE_PX;
  }

  return Math.min(
    MAX_LONG_EDGE_PX,
    Math.max(MIN_LONG_EDGE_PX, Math.round(value)),
  );
}

export function clampPaddingPx(value: number) {
  if (!Number.isFinite(value)) {
    return DEFAULT_PADDING_PX;
  }

  return Math.min(MAX_PADDING_PX, Math.max(MIN_PADDING_PX, Math.round(value)));
}

export function clampPaddingPxForLongEdge(
  paddingPx: number,
  longEdgePx: number,
) {
  return Math.min(paddingPx, Math.max(0, Math.floor((longEdgePx - 1) / 2)));
}

const CANVAS_TOO_SMALL = "image-export:canvas-too-small";

export function isCanvasTooSmall(error: unknown) {
  return error instanceof Error && error.message === CANVAS_TOO_SMALL;
}

export function resolvePngCanvasLayout(
  imageWidth: number,
  imageHeight: number,
  paddingPx: number,
  targetWidthPx?: number,
  targetHeightPx?: number,
) {
  const minimumWidth = imageWidth + paddingPx * 2;
  const minimumHeight = imageHeight + paddingPx * 2;
  if (
    (targetWidthPx != null && targetWidthPx < minimumWidth) ||
    (targetHeightPx != null && targetHeightPx < minimumHeight)
  ) {
    throw new Error(CANVAS_TOO_SMALL);
  }
  const width = targetWidthPx ?? minimumWidth;
  const height = targetHeightPx ?? minimumHeight;
  return {
    width,
    height,
    x: Math.round((width - imageWidth) / 2),
    y: Math.round((height - imageHeight) / 2),
  };
}

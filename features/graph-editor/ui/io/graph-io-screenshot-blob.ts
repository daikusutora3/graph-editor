import { EXPORT_BACKGROUND_COLORS } from "../../adapters/cytoscape/graph-canvas-viewport";
import {
  downloadBlob,
  ensurePngBlob,
  formatTimestamp,
} from "../../adapters/browser/file-actions";
import type { PngExportBackground } from "./graph-io-types";
import {
  clampPaddingPx,
  clampPaddingPxForLongEdge,
  resolvePngCanvasLayout,
  type ScreenshotPreviewInput,
} from "./graph-io-screenshot-state";
import type { GraphCanvasExportOptions } from "../../core/view/types";

export type ExportPng = (options: GraphCanvasExportOptions) => Promise<Blob>;

export async function createScreenshotBlob(
  exportPng: ExportPng,
  {
    background,
    canvasHeightPx,
    canvasWidthPx,
    longEdgePx,
    paddingPx,
    scope,
  }: ScreenshotPreviewInput,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const safePaddingPx =
    scope === "full"
      ? clampPaddingPxForLongEdge(paddingPx, longEdgePx)
      : clampPaddingPx(paddingPx);
  const contentLongEdgePx = Math.max(1, longEdgePx - safePaddingPx * 2);
  const sizeOptions =
    scope === "full"
      ? { maxHeight: contentLongEdgePx, maxWidth: contentLongEdgePx }
      : {};

  const blob = await exportPng({
    scope,
    background,
    ...sizeOptions,
    includeSelection: false,
    signal,
  });
  signal?.throwIfAborted();
  return addPngPadding(
    ensurePngBlob(blob),
    {
      background,
      paddingPx: safePaddingPx,
      targetWidthPx: scope === "natural-fixed" ? canvasWidthPx : undefined,
      targetHeightPx: scope === "natural-fixed" ? canvasHeightPx : undefined,
    },
    signal,
  );
}

export function downloadScreenshot(pngBlob: Blob) {
  downloadBlob(pngBlob, `graph-editor-${formatTimestamp(new Date())}.png`);
}

async function addPngPadding(
  blob: Blob,
  {
    background,
    paddingPx,
    targetHeightPx,
    targetWidthPx,
  }: {
    background: PngExportBackground;
    paddingPx: number;
    targetHeightPx?: number;
    targetWidthPx?: number;
  },
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (paddingPx === 0 && !targetWidthPx && !targetHeightPx) {
    return blob;
  }

  const image = await createImageBitmap(blob);
  let canvas: HTMLCanvasElement;
  try {
    signal?.throwIfAborted();
    const layout = resolvePngCanvasLayout(
      image.width,
      image.height,
      paddingPx,
      targetWidthPx,
      targetHeightPx,
    );
    canvas = document.createElement("canvas");
    canvas.width = layout.width;
    canvas.height = layout.height;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare padded PNG");

    if (background !== "transparent") {
      context.fillStyle = EXPORT_BACKGROUND_COLORS[background];
      context.fillRect(0, 0, canvas.width, canvas.height);
    }

    context.drawImage(image, layout.x, layout.y);
  } finally {
    image.close();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((paddedBlob) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      if (paddedBlob) {
        resolve(paddedBlob);
        return;
      }

      reject(new Error("Could not create padded PNG"));
    }, "image/png");
  });
}

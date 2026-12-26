"use client";

import { IMAGE_EXPORT_ERROR } from "../../adapters/cytoscape/graph-canvas-viewport";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  useGraphCanvasApi,
  useGraphCanvasExportScaleSignature,
  useGraphCanvasViewportSignature,
} from "../../canvas/GraphCanvasProvider";
import { useI18n } from "../../i18n/I18nProvider";
import {
  type PngExportBackground,
  type PngExportScope,
  type ScreenshotCopyState,
  type ScreenshotDownloadState,
  DEFAULT_PADDING_PX,
  DEFAULT_LONG_EDGE_PX,
} from "./graph-io-types";
import {
  clampLongEdgePx,
  clampPaddingPx,
  makeScreenshotInputKey,
  isCanvasTooSmall,
} from "./graph-io-screenshot-state";
import type { ThemeMode } from "@/lib/theme";
import { useScreenshotAction } from "./graph-io-screenshot-action";
import { useScreenshotPreview } from "./use-screenshot-preview";
import {
  createScreenshotBlob,
  downloadScreenshot,
} from "./graph-io-screenshot-blob";
import { writePngBlobToClipboard } from "../../adapters/browser/png-clipboard";

type GraphIOScreenshotOptions = {
  graphRevision: number;
  isGraphEmpty: boolean;
  previewEnabled: boolean;
  theme: ThemeMode;
};

export function useGraphIOScreenshot({
  graphRevision,
  isGraphEmpty,
  previewEnabled,
  theme,
}: GraphIOScreenshotOptions) {
  const { messages } = useI18n();
  const [transparent, setTransparent] = useState(false);
  const [longEdgePx, setLongEdgePxState] = useState(DEFAULT_LONG_EDGE_PX);
  const [canvasWidthPx, setCanvasWidthPx] = useState(1920);
  const [canvasHeightPx, setCanvasHeightPx] = useState(1080);
  const [paddingPx, setPaddingPxState] = useState(DEFAULT_PADDING_PX);
  const [scope, setScopeState] = useState<PngExportScope>("full");
  const mountedRef = useRef(true);
  const { exportPng } = useGraphCanvasApi();
  const exportScaleSignature = useGraphCanvasExportScaleSignature(
    previewEnabled && (scope === "natural" || scope === "natural-fixed"),
  );
  const viewportSignature = useGraphCanvasViewportSignature(
    previewEnabled && scope === "viewport",
  );
  const solidBackground: "white" | "black" =
    theme === "dark" ? "black" : "white";
  const effectiveBackground: PngExportBackground = transparent
    ? "transparent"
    : solidBackground;
  const currentPreviewInput = useMemo(
    () => ({
      background: effectiveBackground,
      canvasHeightPx,
      canvasWidthPx,
      graphRevision,
      longEdgePx,
      paddingPx,
      scope,
      theme,
      exportScaleSignature,
      viewportSignature,
    }),
    [
      longEdgePx,
      canvasHeightPx,
      canvasWidthPx,
      paddingPx,
      effectiveBackground,
      graphRevision,
      scope,
      theme,
      exportScaleSignature,
      viewportSignature,
    ],
  );
  const currentPreviewInputKey = useMemo(
    () => makeScreenshotInputKey(currentPreviewInput),
    [currentPreviewInput],
  );
  const { preview, canvasTooSmall, clearPreviewMessage } = useScreenshotPreview(
    {
      input: currentPreviewInput,
      inputKey: currentPreviewInputKey,
      enabled: previewEnabled,
      exportPng,
      isGraphEmpty,
    },
  );
  const copyAction = useScreenshotAction<
    Exclude<ScreenshotCopyState, "copying">
  >(currentPreviewInputKey, mountedRef);
  const downloadAction = useScreenshotAction<
    Exclude<ScreenshotDownloadState, "saving">
  >(currentPreviewInputKey, mountedRef);
  const copyState: ScreenshotCopyState = copyAction.pending
    ? "copying"
    : copyAction.state;
  const downloadState: ScreenshotDownloadState = downloadAction.pending
    ? "saving"
    : downloadAction.state;
  const copyMessage = copyAction.message;
  const downloadMessage =
    downloadAction.message ||
    (canvasTooSmall ? messages.screenshot.canvasTooSmall : "");

  const resetFeedback = () => {
    copyAction.resetFeedback();
    downloadAction.resetFeedback();
    clearPreviewMessage();
  };

  const copy = () => {
    if (isGraphEmpty) return;
    const ticket = copyAction.begin();
    if (!ticket) return;
    downloadAction.clearFeedback();
    const pngBlobPromise = createScreenshotBlob(exportPng, currentPreviewInput);

    const markFailed = (message: string) => {
      if (mountedRef.current) console.warn("Screenshot copy failed", message);
      copyAction.finish(ticket, "blocked", message);
    };

    const copyBlob = async () => {
      try {
        await writePngBlobToClipboard(pngBlobPromise);
        copyAction.finish(ticket, "copied");
      } catch (error) {
        console.warn("Clipboard image write failed", error);
        try {
          const pngBlob = await pngBlobPromise;
          downloadScreenshot(pngBlob);
          copyAction.finish(
            ticket,
            "saved",
            messages.screenshot.copyFallbackSaved,
          );
        } catch (downloadError) {
          console.warn("Fallback screenshot download failed", downloadError);
          markFailed(
            isCanvasTooSmall(downloadError)
              ? messages.screenshot.canvasTooSmall
              : messages.screenshot.copyFailed,
          );
        }
      }
    };

    void copyBlob();
  };

  const download = () => {
    if (isGraphEmpty) return;
    const ticket = downloadAction.begin();
    if (!ticket) return;
    copyAction.clearFeedback();
    clearPreviewMessage();

    const markFailed = (message: string) => {
      if (mountedRef.current)
        console.warn("Screenshot download failed", message);
      downloadAction.finish(ticket, "failed", message);
    };

    const saveBlob = (pngBlob: Blob) => {
      try {
        downloadScreenshot(pngBlob);
        downloadAction.finish(ticket, "saved");
      } catch (error) {
        console.warn("PNG download failed", error);
        markFailed(messages.screenshot.downloadFailed);
      }
    };

    void createScreenshotBlob(exportPng, currentPreviewInput)
      .then(saveBlob)
      .catch((error) =>
        markFailed(
          error instanceof Error &&
            error.message === IMAGE_EXPORT_ERROR.emptyGraph
            ? messages.screenshot.emptyGraph
            : isCanvasTooSmall(error)
              ? messages.screenshot.canvasTooSmall
              : messages.screenshot.downloadFailed,
        ),
      );
  };

  const setBackground = (nextBackground: PngExportBackground) => {
    setTransparent(nextBackground === "transparent");
    resetFeedback();
  };

  const setPaddingPx = (nextPaddingPx: number) => {
    setPaddingPxState(clampPaddingPx(nextPaddingPx));
    resetFeedback();
  };

  const setLongEdgePx = (nextLongEdgePx: number) => {
    setLongEdgePxState(clampLongEdgePx(nextLongEdgePx));
    resetFeedback();
  };

  const setCanvasWidth = (value: number) => {
    setCanvasWidthPx(value);
    resetFeedback();
  };

  const setCanvasHeight = (value: number) => {
    setCanvasHeightPx(value);
    resetFeedback();
  };

  const setScope = (nextScope: PngExportScope) => {
    setScopeState(nextScope);
    resetFeedback();
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  return {
    canvasHeightPx,
    canvasWidthPx,
    copy,
    copyMessage,
    copyState,
    download,
    downloadMessage,
    downloadState,
    effectiveBackground,
    longEdgePx,
    paddingPx,
    preview,
    scope,
    setBackground,
    setCanvasHeightPx: setCanvasHeight,
    setCanvasWidthPx: setCanvasWidth,
    setLongEdgePx,
    setPaddingPx,
    setScope,
    solidBackground,
  };
}

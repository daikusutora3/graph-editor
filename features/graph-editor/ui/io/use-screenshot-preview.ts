"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ScreenshotPreview } from "./graph-io-types";
import {
  createEmptyScreenshotPreview,
  type ScreenshotPreviewInput,
  isCanvasTooSmall,
} from "./graph-io-screenshot-state";
import { useDebouncedValue } from "../hooks/use-debounced-value";
import {
  type ExportPng,
  createScreenshotBlob,
} from "./graph-io-screenshot-blob";

// Only preview requests are cancellable. Copy and download keep the exact
// input the user chose, even after the panel has closed.
export function useScreenshotPreview({
  input,
  inputKey,
  exportPng,
  enabled,
  isGraphEmpty,
}: {
  input: ScreenshotPreviewInput;
  inputKey: string;
  exportPng: ExportPng;
  enabled: boolean;
  isGraphEmpty: boolean;
}) {
  const [preview, setPreview] = useState<ScreenshotPreview>(
    createEmptyScreenshotPreview,
  );
  const [tooSmallKey, setTooSmallKey] = useState<string | null>(null);
  const ready = useRef<{ inputKey: string; url: string } | null>(null);
  const debouncedKey = useDebouncedValue(inputKey, 150);

  // The key covers the render inputs. A fresh callback from the canvas
  // provider should not cancel and restart an identical image request.
  const createPreviewBlob = useEffectEvent((signal: AbortSignal) =>
    createScreenshotBlob(exportPng, input, signal),
  );

  function releasePreview() {
    if (ready.current) URL.revokeObjectURL(ready.current.url);
    ready.current = null;
  }

  useEffect(() => releasePreview, []);
  useEffect(() => {
    if (isGraphEmpty) {
      releasePreview();
      setPreview(createEmptyScreenshotPreview());
      setTooSmallKey(null);
      return;
    }
    if (
      !enabled ||
      inputKey !== debouncedKey ||
      ready.current?.inputKey === inputKey
    )
      return;

    const controller = new AbortController();
    const { signal } = controller;

    async function refresh() {
      // Leave the decoded preview visible until its replacement is ready.
      if (!ready.current)
        setPreview({
          ...createEmptyScreenshotPreview(),
          inputKey,
          state: "loading",
        });
      let url = "";
      try {
        const blob = await createPreviewBlob(signal);
        signal.throwIfAborted();
        url = URL.createObjectURL(blob);
        const dimensions = await readImageDimensions(url, signal);
        if (signal.aborted) return;
        releasePreview();
        ready.current = { inputKey, url };
        setTooSmallKey(null);
        setPreview({ ...dimensions, inputKey, state: "ready", url });
        url = "";
      } catch (error) {
        if (signal.aborted) return;
        console.warn("Screenshot preview failed", error);
        setTooSmallKey(isCanvasTooSmall(error) ? inputKey : null);
        releasePreview();
        setPreview({
          ...createEmptyScreenshotPreview(),
          inputKey,
          state: "failed",
        });
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    }

    void refresh();
    return () => controller.abort();
  }, [debouncedKey, enabled, inputKey, isGraphEmpty]);

  return {
    preview: isGraphEmpty ? createEmptyScreenshotPreview() : preview,
    canvasTooSmall: tooSmallKey === inputKey,
    clearPreviewMessage: () => setTooSmallKey(null),
  };
}

function readImageDimensions(url: string, signal?: AbortSignal) {
  return new Promise<{ height: number; width: number }>((resolve, reject) => {
    const image = new Image();
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      image.onload = null;
      image.onerror = null;
    };
    const onAbort = () => {
      cleanup();
      image.src = "";
      reject(signal?.reason);
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    image.onload = () => {
      cleanup();
      resolve({
        height: image.naturalHeight,
        width: image.naturalWidth,
      });
    };
    image.onerror = () => {
      cleanup();
      reject(new Error("Could not read PNG dimensions"));
    };
    image.src = url;
  });
}

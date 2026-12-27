"use client";

import { useStore } from "jotai";
import { useEffect } from "react";

import { useGraphCanvasApi } from "../canvas/GraphCanvasProvider";
import type { GraphModelContext } from "./graph-webmcp";

export function useGraphWebMcp(ready: boolean) {
  const store = useStore();
  const { requestFit } = useGraphCanvasApi();
  useEffect(() => {
    if (!ready) return;
    const modelContext = (
      document as Document & { modelContext?: GraphModelContext }
    ).modelContext;
    if (!modelContext || typeof modelContext.registerTool !== "function")
      return;
    let active = true;
    let dispose: (() => void) | undefined;
    void import("./graph-webmcp")
      .then(({ registerGraphWebMcp }) => {
        if (active)
          dispose = registerGraphWebMcp(modelContext, store, requestFit);
      })
      .catch(() => {
        // A failed optional module must not prevent local editing.
      });
    return () => {
      active = false;
      dispose?.();
    };
  }, [ready, requestFit, store]);
}

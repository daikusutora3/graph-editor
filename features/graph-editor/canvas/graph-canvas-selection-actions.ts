"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useCallback } from "react";

import type { SelectionState, SelectionTarget } from "../core/view/types";

import { selectionForTarget } from "../shell/state/editor-selection";
import type { CanvasPointer } from "./graph-canvas-types";

type UseGraphCanvasSelectionActionsOptions = {
  hitboxLayerRef: MutableRefObject<HTMLDivElement | null>;
  selectionRef: MutableRefObject<SelectionState>;
  setSelection: Dispatch<SetStateAction<SelectionState>>;
};

export function useGraphCanvasSelectionActions({
  hitboxLayerRef,
  selectionRef,
  setSelection,
}: UseGraphCanvasSelectionActionsOptions) {
  const selectTarget = useCallback(
    (target: SelectionTarget, additive: boolean) => {
      setSelection((current) =>
        selectionForTarget(target, current, additive ? "toggle" : "replace"),
      );
    },
    [setSelection],
  );

  const syncContextSelection = useCallback(
    (target: SelectionTarget) => {
      const currentSelection = selectionRef.current;

      const nextSelection = selectionForTarget(
        target,
        currentSelection,
        "context",
      );
      if (nextSelection !== currentSelection) setSelection(nextSelection);
    },
    [selectionRef, setSelection],
  );

  // Hitboxes and the edge being drawn share this layer, which moves with the
  // view while panning.
  const hitboxPointFromPointer = useCallback(
    (event: CanvasPointer) => {
      const rect = hitboxLayerRef.current?.getBoundingClientRect();

      return {
        x: rect ? event.clientX - rect.left : event.clientX,
        y: rect ? event.clientY - rect.top : event.clientY,
      };
    },
    [hitboxLayerRef],
  );

  return {
    hitboxPointFromPointer,
    selectTarget,
    syncContextSelection,
  };
}

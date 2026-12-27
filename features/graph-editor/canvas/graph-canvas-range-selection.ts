"use client";

import type { Core } from "cytoscape";
import { useAtomValue } from "jotai";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useRef,
  type RefObject,
} from "react";
import { rangeSelectionFilterAtom } from "../shell/state/editor-atoms";
import { useRangeSelectionPointerForwarding } from "./graph-canvas-range-selection-forwarding";
import { useRangeSelectionPreview } from "./graph-canvas-range-selection-preview";
import { useRangeSelectionKey } from "./use-range-selection-key";
import { rangeSelectionFilterFromModifiers } from "./range-selection-filter";
import type { RangeSelectionFilter } from "../core/view/types";

export function useGraphCanvasRangeSelection({
  containerRef,
  cyRef,
  enabled,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  cyRef: RefObject<Core | null>;
  enabled: boolean;
}) {
  const keyActive = useRangeSelectionKey();
  const filter = useAtomValue(rangeSelectionFilterAtom);
  const rangeSelectionFilterRef = useRef<RangeSelectionFilter>("all");
  const preview = useRangeSelectionPreview({
    containerRef,
    cyRef,
    enabled,
    rangeSelectionFilterRef,
  });
  const forward = useRangeSelectionPointerForwarding({ containerRef, enabled });
  const startOnCanvas = useCallback(
    (event: ReactPointerEvent<Element>) => {
      rangeSelectionFilterRef.current = rangeSelectionFilterFromModifiers(
        event,
        filter,
      );
      preview(event);
    },
    [filter, preview],
  );
  const startOnHitbox = useCallback(
    (event: ReactPointerEvent<Element>) => {
      startOnCanvas(event);
      return forward(event);
    },
    [forward, startOnCanvas],
  );
  return {
    active: enabled && keyActive,
    rangeSelectionFilterRef,
    startOnCanvas,
    startOnHitbox,
  };
}

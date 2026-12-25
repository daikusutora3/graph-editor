"use client";

import type { RefObject } from "react";
import { useEffect } from "react";

/** What Cytoscape reads from each event. Safari reports trackpad pinches as gestures. */
const ZOOM_GESTURES = {
  wheel: ["clientX", "clientY", "deltaY", "deltaMode"],
  touchstart: ["touches"],
  gesturestart: ["clientX", "clientY"],
  gesturechange: ["clientX", "clientY", "scale"],
};

type ZoomGesture = Event &
  Partial<Pick<WheelEvent, "buttons">> &
  Partial<Pick<TouchEvent, "touches">>;

/**
 * The hit areas lie over the canvas, so zooming on a vertex or an edge would
 * not reach Cytoscape. This hands it those gestures.
 */
export function useZoomGestures({
  containerRef,
  hitboxLayerRef,
}: {
  containerRef: RefObject<HTMLElement | null>;
  hitboxLayerRef: RefObject<HTMLElement | null>;
}) {
  useEffect(() => {
    const layer = hitboxLayerRef.current;
    if (!layer) return;
    return forwardZoomGestures(
      layer,
      () => containerRef.current?.querySelector("canvas") ?? null,
    );
  }, [containerRef, hitboxLayerRef]);
}

export function forwardZoomGestures(
  layer: EventTarget,
  findCanvas: () => EventTarget | null,
) {
  const forward = (event: ZoomGesture) => {
    // One finger works on the item under it. Two of them zoom, and Cytoscape
    // follows their moves on the window from there.
    if (event.touches && event.touches.length < 2) return;
    // Zooming would pull a vertex or an edge away from the button that drags it.
    if (event.buttons) {
      event.preventDefault();
      return;
    }

    const copy = new Event(event.type, { bubbles: true, cancelable: true });
    for (const field of ZOOM_GESTURES[event.type as keyof typeof ZOOM_GESTURES])
      Object.defineProperty(copy, field, {
        value: event[field as keyof ZoomGesture],
      });
    if (findCanvas()?.dispatchEvent(copy) === false) event.preventDefault();
  };

  const types = Object.keys(ZOOM_GESTURES);
  for (const type of types)
    layer.addEventListener(type, forward, { passive: false });
  return () => {
    for (const type of types) layer.removeEventListener(type, forward);
  };
}

/** Whether another finger is down already, so this one starts a pinch. */
export function isExtraFinger({
  isPrimary,
  pointerType,
}: Pick<PointerEvent, "isPrimary" | "pointerType">) {
  return pointerType === "touch" && !isPrimary;
}

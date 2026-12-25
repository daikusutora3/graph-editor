const CANVAS = "[data-canvas-ready]";

/** Knows whether something on the canvas is being pressed or dragged. */
export function trackCanvasPointers() {
  const pressed = new Set<number>();
  let waiting: (() => void)[] = [];
  const settle = () => {
    if (pressed.size > 0) return;
    const ready = waiting;
    waiting = [];
    ready.forEach((resolve) => resolve());
  };
  const onDown = (event: PointerEvent) => {
    // A release outside the window can go unnoticed.
    if (event.isPrimary) pressed.clear();
    if (event.target instanceof Element && event.target.closest(CANVAS))
      pressed.add(event.pointerId);
  };
  // The canvas finishes a drag in handlers of its own, which run after this.
  const onUp = (event: PointerEvent) => {
    pressed.delete(event.pointerId);
    window.setTimeout(settle, 0);
  };
  const onLeave = () => {
    pressed.clear();
    window.setTimeout(settle, 0);
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("blur", onLeave);
  return {
    whenReleased: () =>
      pressed.size === 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            waiting.push(resolve);
          }),
    stop: () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("blur", onLeave);
      onLeave();
    },
  };
}

"use client";

import { useRef, useLayoutEffect } from "react";

/** The dock and the canvas share the same width, even after reopening the code. */
export function TikzResizeHandle({ label }: { label: string }) {
  const handleRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; offset: number } | null>(null);

  useLayoutEffect(() => {
    const handle = handleRef.current;
    const dock = handle?.parentElement;
    const root = dock?.closest<HTMLElement>("[data-layout]");
    if (!handle || !dock || !root) return;
    const observer = new ResizeObserver(() => {
      if (root.clientWidth)
        handle.setAttribute(
          "aria-valuenow",
          String(Math.round((100 * dock.offsetWidth) / root.clientWidth)),
        );
    });
    observer.observe(dock);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  function resize(width?: number) {
    const root = handleRef.current?.closest<HTMLElement>("[data-layout]");
    if (!root) return;
    if (width === undefined) root.style.removeProperty("--ge-tikz-width");
    else
      root.style.setProperty(
        "--ge-tikz-width",
        `${Math.round(Math.max(0, width))}px`,
      );
  }

  return (
    <div
      ref={handleRef}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={40}
      className="group absolute top-1/2 right-0 flex h-24 w-2.5 -translate-y-1/2 cursor-col-resize touch-none items-center justify-end rounded-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        const handle = event.currentTarget;
        drag.current = {
          id: event.pointerId,
          offset: event.clientX - handle.parentElement!.offsetWidth,
        };
        handle.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current?.id === event.pointerId)
          resize(event.clientX - drag.current.offset);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={() => resize()}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          resize(
            event.currentTarget.parentElement!.offsetWidth +
              (event.key === "ArrowLeft" ? -16 : 16),
          );
        } else if (event.key === "Enter") resize();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <span className="h-10 w-1 rounded-full bg-[var(--control-border)] group-hover:bg-[var(--accent)] group-focus-visible:bg-[var(--accent)]" />
    </div>
  );
}

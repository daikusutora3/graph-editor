"use client";

import type { Core } from "cytoscape";
import { Maximize2, Minus, Plus } from "lucide-react";
import { type RefObject, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { Button, IconButton } from "@/components/ui/controls";
import type { EditorLayout } from "../core/view/types";
import { cn } from "@/lib/utils";

type ZoomControlsProps = {
  disabled: boolean;
  maxZoom: number;
  minZoom: number;
  zoomPercent: number;
  onFitView: () => void;
  onResetZoom: () => void;
  onZoom: (direction: -1 | 1) => void;
};

type GraphCanvasControlsProps = ZoomControlsProps & {
  layout: EditorLayout;
  isGraphOutOfView: boolean;
  children: ReactNode;
};

export function GraphCanvasControls({
  layout,
  isGraphOutOfView,
  children,
  ...zoom
}: GraphCanvasControlsProps) {
  if (layout !== "mobile") {
    return (
      <div
        className={cn(
          "@container/canvas-controls pointer-events-none absolute right-4 bottom-4 left-[calc(var(--ge-canvas-left)+1rem)] z-40 grid items-end gap-3",
          layout === "compact"
            ? "grid-cols-[minmax(0,1fr)_auto]"
            : "grid-cols-[1fr_auto_1fr]",
        )}
      >
        {layout === "desktop" ? <span /> : null}
        <div className="flex min-w-0 justify-center">{children}</div>
        <div className="flex justify-end">
          <ZoomControls {...zoom} hasSelection={Boolean(children)} />
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-[var(--ge-mobile-controls-bottom,92px)] z-40 flex flex-col items-stretch gap-2">
      {isGraphOutOfView ? (
        <div className="flex justify-end">
          <FitToViewButton onFitView={zoom.onFitView} />
        </div>
      ) : null}
      {children}
    </div>
  );
}

function ZoomControls({
  disabled,
  hasSelection,
  maxZoom,
  minZoom,
  zoomPercent,
  onFitView,
  onResetZoom,
  onZoom,
}: ZoomControlsProps & { hasSelection: boolean }) {
  const { messages } = useI18n();
  const minZoomPercent = Math.round(minZoom * 100);
  const maxZoomPercent = Math.round(maxZoom * 100);
  const zoomOutDisabled = disabled || zoomPercent <= minZoomPercent;
  const zoomInDisabled = disabled || zoomPercent >= maxZoomPercent;

  return (
    <div
      data-canvas-zoom-controls
      className="ge-panel pointer-events-auto relative z-40 flex min-h-bar items-center gap-0.5 rounded-bar px-1 touch:gap-1"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {/* Keep Fit available when the selection takes most of a narrow canvas. */}
      <div
        className={cn(
          "contents",
          hasSelection && "@max-[560px]/canvas-controls:hidden",
        )}
      >
        <IconButton
          className="size-11"
          disabled={zoomOutDisabled}
          label={messages.canvas.zoomOut}
          size="lg"
          tooltipSide="top"
          onClick={() => onZoom(-1)}
        >
          <Minus className="size-icon-sm" />
        </IconButton>
        <Button
          aria-label={messages.canvas.resetZoom(zoomPercent)}
          tooltip={messages.canvas.resetZoom(zoomPercent)}
          tooltipSide="top"
          disabled={disabled}
          className="h-11 min-w-[60px] px-2 font-mono tabular-nums touch:min-w-14"
          onClick={onResetZoom}
        >
          {zoomPercent}%
        </Button>
        <IconButton
          className="size-11"
          disabled={zoomInDisabled}
          label={messages.canvas.zoomIn}
          size="lg"
          tooltipSide="top"
          onClick={() => onZoom(1)}
        >
          <Plus className="size-icon-sm" />
        </IconButton>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-[var(--line)]" />
      </div>
      <IconButton
        className="size-11"
        disabled={disabled}
        label={messages.canvas.fitGraphTitle}
        size="lg"
        tooltipSide="top"
        onClick={onFitView}
      >
        <Maximize2 className="size-icon-sm" />
      </IconButton>
    </div>
  );
}

function FitToViewButton({ onFitView }: { onFitView: () => void }) {
  const { messages } = useI18n();

  return (
    <IconButton
      className="ge-panel ge-pop pointer-events-auto size-11 rounded-bar"
      label={messages.canvas.fitGraphTitle}
      tooltipSide="top"
      onClick={onFitView}
    >
      <Maximize2 className="size-icon-lg" aria-hidden="true" />
    </IconButton>
  );
}

/** Shows the zoom while the user pinches or scrolls to change it. */
export function ZoomBadge({
  cyRef,
  zoomPercent,
}: {
  cyRef: RefObject<Core | null>;
  zoomPercent: number;
}) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    let timeoutId: number | undefined;
    const show = () => {
      setShown(true);
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => setShown(false), 1200);
    };
    cy.on("pinchzoom scrollzoom", show);

    return () => {
      window.clearTimeout(timeoutId);
      if (!cy.destroyed()) cy.off("pinchzoom scrollzoom", show);
    };
  }, [cyRef]);

  if (!shown) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--ge-top-chrome-bottom,64px)+var(--ge-unfinished-tikz-height)+8px)] z-[60] flex justify-center">
      <span
        role="status"
        aria-live="polite"
        className="ge-pop inline-flex h-[30px] items-center rounded-full bg-[var(--inverse)] px-3 font-mono text-xs font-semibold text-[var(--inverse-text)] tabular-nums"
      >
        {zoomPercent}%
      </span>
    </div>
  );
}

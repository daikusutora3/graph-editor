"use client";

import { ClipboardCopy, Download } from "lucide-react";
import { useId } from "react";

import {
  Button,
  ControlRow,
  Disclosure,
  PanelActions,
  Segment,
  Slider,
} from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { EXPORT_BACKGROUND_COLORS } from "../../adapters/cytoscape/graph-canvas-viewport";
import { useI18n } from "../../i18n/I18nProvider";
import {
  DEFAULT_PADDING_PX,
  MAX_LONG_EDGE_PX,
  MAX_PADDING_PX,
  MIN_LONG_EDGE_PX,
  MIN_PADDING_PX,
  PNG_EXPORT_LONG_EDGE_PRESETS,
  type PngExportBackground,
  type PngExportScope,
  type ScreenshotCopyState,
  type ScreenshotDownloadState,
  type ScreenshotPreview,
} from "../io/graph-io-types";
import { PngDimensionInput } from "./PngDimensionInput";
import { surface } from "@/components/ui/surfaces";

const LONG_EDGE_STEP = 20;
const PADDING_STEP = 4;

type PngPanelBodyProps = {
  background: PngExportBackground;
  canvasHeightPx: number;
  canvasWidthPx: number;
  longEdgePx: number;
  mobile: boolean;
  paddingPx: number;
  preview: ScreenshotPreview;
  scope: PngExportScope;
  solidBackground: "white" | "black";
  onBackgroundChange: (background: PngExportBackground) => void;
  onCanvasHeightChange: (value: number) => void;
  onCanvasWidthChange: (value: number) => void;
  onLongEdgeChange: (value: number) => void;
  onPaddingChange: (value: number) => void;
  onScopeChange: (scope: PngExportScope) => void;
};

export function PngPanelBody({
  background,
  canvasHeightPx,
  canvasWidthPx,
  longEdgePx,
  mobile,
  paddingPx,
  preview,
  scope,
  solidBackground,
  onBackgroundChange,
  onCanvasHeightChange,
  onCanvasWidthChange,
  onLongEdgeChange,
  onPaddingChange,
  onScopeChange,
}: PngPanelBodyProps) {
  const { messages } = useI18n();
  const segmentSize = mobile ? "md" : "sm";
  const transparent = background === "transparent";
  const ready = preview.state === "ready" && preview.width && preview.height;
  const previewHeight = ready
    ? Math.min(220, Math.round((340 * preview.height!) / preview.width!))
    : 160;

  return (
    <>
      <section
        aria-label={messages.screenshot.preview}
        className={cn(surface.inset, "shrink-0 overflow-hidden")}
      >
        <div
          className={cn(
            "relative grid w-full place-items-center overflow-hidden",
            // Only behind the image: the messages would be hard to read on it.
            transparent && ready && "ge-checker",
          )}
          style={{
            // Short screens keep the options in view below the preview.
            height: `min(${previewHeight}px, max(120px, 28dvh))`,
            background: transparent
              ? undefined
              : EXPORT_BACKGROUND_COLORS[solidBackground],
          }}
        >
          {ready && preview.url ? (
            <img
              src={preview.url}
              alt={messages.screenshot.previewAlt}
              className="absolute inset-0 h-full w-full object-contain"
              draggable={false}
            />
          ) : (
            <span className="px-3 text-center text-xs leading-snug font-semibold text-[var(--muted)]">
              {preview.state === "loading"
                ? messages.screenshot.previewLoading
                : preview.state === "failed"
                  ? messages.screenshot.previewFailed
                  : messages.screenshot.previewEmpty}
            </span>
          )}
        </div>
      </section>
      <div className="flex min-w-0 flex-col gap-3">
        <ControlRow label={messages.screenshot.scope}>
          <Segment
            label={messages.screenshot.scope}
            size={segmentSize}
            value={scope === "viewport" ? "viewport" : "full"}
            options={[
              { label: messages.chrome.pngScopeFull, value: "full" },
              { label: messages.chrome.pngScopeView, value: "viewport" },
            ]}
            onChange={onScopeChange}
          />
        </ControlRow>
        <ControlRow label={messages.screenshot.background}>
          <Segment
            label={messages.screenshot.background}
            size={segmentSize}
            value={background}
            options={[
              {
                label:
                  solidBackground === "black"
                    ? messages.screenshot.black
                    : messages.screenshot.white,
                value: solidBackground,
              },
              {
                label: messages.chrome.pngTransparent,
                value: "transparent" as const,
              },
            ]}
            onChange={onBackgroundChange}
          />
        </ControlRow>

        {scope === "full" ? (
          <Slider
            label={messages.chrome.pngSize}
            max={MAX_LONG_EDGE_PX}
            min={MIN_LONG_EDGE_PX}
            name="screenshot-long-edge"
            step={LONG_EDGE_STEP}
            value={longEdgePx}
            presets={PNG_EXPORT_LONG_EDGE_PRESETS}
            onChange={onLongEdgeChange}
          />
        ) : null}

        <Disclosure
          label={messages.screenshot.details}
          defaultOpen={
            scope === "natural" ||
            scope === "natural-fixed" ||
            paddingPx !== DEFAULT_PADDING_PX
          }
        >
          {scope !== "viewport" ? (
            <ControlRow label={messages.screenshot.imageSize} layout="stacked">
              <Segment
                label={messages.screenshot.imageSize}
                size={segmentSize}
                value={scope}
                options={[
                  { label: messages.screenshot.fixedLongEdge, value: "full" },
                  { label: messages.screenshot.natural, value: "natural" },
                  {
                    label: messages.screenshot.naturalFixed,
                    value: "natural-fixed",
                  },
                ]}
                onChange={onScopeChange}
              />
            </ControlRow>
          ) : null}

          {scope === "natural-fixed" ? (
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [
                    "width",
                    messages.screenshot.canvasWidth,
                    canvasWidthPx,
                    onCanvasWidthChange,
                  ],
                  [
                    "height",
                    messages.screenshot.canvasHeight,
                    canvasHeightPx,
                    onCanvasHeightChange,
                  ],
                ] as const
              ).map(([dimension, label, value, onChange]) => (
                <PngDimensionInput
                  key={dimension}
                  label={label}
                  value={value}
                  onChange={onChange}
                />
              ))}
            </div>
          ) : null}

          <Slider
            label={messages.chrome.pngPadding}
            max={MAX_PADDING_PX}
            min={MIN_PADDING_PX}
            name="screenshot-padding"
            step={PADDING_STEP}
            value={paddingPx}
            onChange={onPaddingChange}
          />
        </Disclosure>
      </div>
    </>
  );
}

export function PngPanelFooter({
  copyState,
  downloadState,
  isGraphEmpty,
  message,
  onCopy,
  onDownload,
}: {
  copyState: ScreenshotCopyState;
  downloadState: ScreenshotDownloadState;
  isGraphEmpty: boolean;
  /** Why saving, copying, or the preview failed. */
  message: string;
  onCopy: () => void;
  onDownload: () => void;
}) {
  const { messages } = useI18n();
  const messageId = useId();
  const copyVariant = isGraphEmpty
    ? "disabled"
    : copyState === "copied" || copyState === "saved"
      ? "success"
      : copyState === "blocked"
        ? "warning"
        : "primary";
  const copyLabel =
    copyState === "copying"
      ? messages.chrome.pngCopying
      : copyState === "copied"
        ? messages.chrome.pngCopied
        : copyState === "saved"
          ? messages.chrome.pngSaved
          : copyState === "blocked"
            ? messages.chrome.pngFailed
            : messages.chrome.pngCopy;

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <PanelActions>
        <Button
          aria-busy={downloadState === "saving"}
          aria-describedby={message ? messageId : undefined}
          disabled={isGraphEmpty || downloadState === "saving"}
          size="lg"
          wrap
          variant={isGraphEmpty ? "disabled" : "secondary"}
          onClick={onDownload}
        >
          <Download className="size-icon-sm" aria-hidden="true" />
          {downloadState === "saving"
            ? messages.chrome.pngSaving
            : messages.chrome.pngSave}
        </Button>
        <Button
          aria-busy={copyState === "copying"}
          aria-describedby={message ? messageId : undefined}
          disabled={isGraphEmpty || copyState === "copying"}
          size="lg"
          wrap
          variant={copyVariant}
          onClick={onCopy}
        >
          <ClipboardCopy className="size-icon-sm" aria-hidden="true" />
          {copyLabel}
        </Button>
      </PanelActions>
      <p
        id={messageId}
        role="status"
        className={
          message ? "text-xs leading-relaxed text-[var(--text-2)]" : "sr-only"
        }
      >
        {message}
      </p>
    </div>
  );
}

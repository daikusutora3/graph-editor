"use client";

import {
  type CSSProperties,
  type MutableRefObject,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import { useI18n } from "../i18n/I18nProvider";
import type { NodeHitbox } from "../adapters/cytoscape/graph-canvas-hitboxes";
import type { InlineEditTarget } from "../core/graph/inline-edit-commit";
import type { RenderedPoint } from "../core/view/types";
import { clampInlineEditCenterX } from "./graph-canvas-inline-edit";

type EdgeDraftLineProps = {
  hasError: boolean;
  segment: { source: RenderedPoint; target: RenderedPoint } | null;
  showTargetMarker: boolean;
};

export function EdgeDraftLine({
  hasError,
  segment,
  showTargetMarker,
}: EdgeDraftLineProps) {
  if (!segment) {
    return null;
  }

  return (
    <svg
      className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
      aria-hidden="true"
    >
      <line
        x1={segment.source.x}
        y1={segment.source.y}
        x2={segment.target.x}
        y2={segment.target.y}
        stroke={hasError ? "var(--danger)" : "var(--accent)"}
        strokeWidth="2.5"
        strokeDasharray="8 7"
        strokeLinecap="round"
      />
      {showTargetMarker ? (
        <circle
          cx={segment.target.x}
          cy={segment.target.y}
          r="5"
          fill={hasError ? "var(--danger-fill)" : "var(--accent-fill)"}
          stroke={hasError ? "var(--danger)" : "var(--accent)"}
          strokeWidth="1.5"
        />
      ) : null}
    </svg>
  );
}

/** How far the ring around a new vertex or edge end spreads, in pixels. */
const FEEDBACK_GROWTH = 44;

export function EditFeedbackNodes({
  feedbackId,
  nodes,
}: {
  feedbackId: number | null;
  nodes: NodeHitbox[];
}) {
  return (
    <>
      {nodes.map((node) => (
        <span
          key={`${feedbackId}:${node.id}`}
          className="ge-edit-feedback-node pointer-events-none absolute z-[18] rounded-full border-2"
          style={
            {
              left: node.x,
              top: node.y,
              width: node.width,
              height: node.height,
              "--ge-grow-x": 1 + FEEDBACK_GROWTH / node.width,
              "--ge-grow-y": 1 + FEEDBACK_GROWTH / node.height,
            } as CSSProperties
          }
        />
      ))}
    </>
  );
}

type InlineEditFormProps = {
  edit: InlineEditTarget | null;
  inputRef: RefObject<HTMLInputElement | null>;
  isComposingRef: MutableRefObject<boolean>;
  position: RenderedPoint | null;
  style?: CSSProperties;
  onCancel: () => void;
  onCommit: () => void;
  onValueChange: (value: string) => void;
};

export function InlineEditForm({
  edit,
  inputRef,
  isComposingRef,
  position,
  style,
  onCancel,
  onCommit,
  onValueChange,
}: InlineEditFormProps) {
  const { messages } = useI18n();
  const formRef = useRef<HTMLFormElement | null>(null);

  useLayoutEffect(() => {
    const form = formRef.current;
    const canvas = form?.closest<HTMLElement>("[data-canvas-ready]");

    if (!form || !canvas || !position) return;

    const fitHorizontally = () => {
      const bounds = form.getBoundingClientRect();
      const canvasBounds = canvas.getBoundingClientRect();
      if (!bounds.width || !canvasBounds.width) return;

      const currentLeft = parseFloat(form.style.left);
      const centerX =
        bounds.left +
        bounds.width / 2 -
        canvasBounds.left +
        position.x -
        currentLeft;
      const clampedX = clampInlineEditCenterX(
        centerX,
        bounds.width,
        canvasBounds.width,
      );
      form.style.left = `${position.x + clampedX - centerX}px`;
    };

    fitHorizontally();
    const observer = new ResizeObserver(fitHorizontally);
    observer.observe(form);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [edit, position, style]);

  if (!edit || !position) {
    return null;
  }

  return (
    <form
      ref={formRef}
      className={[
        "ge-inline-edit-form pointer-events-auto absolute z-40 -translate-x-1/2 -translate-y-1/2",
        edit.kind === "node-label"
          ? "ge-inline-edit-form-node"
          : "ge-inline-edit-form-edge",
      ].join(" ")}
      style={{
        left: position.x,
        top: position.y,
        ...style,
      }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (isComposingRef.current) {
          return;
        }
        onCommit();
      }}
    >
      <input
        ref={inputRef}
        name={`graph-${edit.kind}`}
        value={edit.value}
        aria-label={
          edit.kind === "node-label"
            ? messages.canvas.editNodeLabel
            : edit.kind === "edge-weight"
              ? messages.canvas.editEdgeWeight
              : messages.canvas.editEdgeLabel
        }
        aria-invalid={Boolean(edit.error)}
        autoComplete="off"
        inputMode="text"
        onChange={(event) => onValueChange(event.target.value)}
        onBlur={onCommit}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
        }}
        onKeyDown={(event) => {
          event.stopPropagation();

          if (
            isComposingRef.current ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          ) {
            return;
          }

          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }

          if (event.key === "Enter") {
            event.preventDefault();
            onCommit();
          }
        }}
        className={[
          "ge-inline-edit-input",
          edit.kind === "node-label"
            ? "ge-inline-edit-input-node"
            : "ge-inline-edit-input-edge",
          edit.error
            ? "ge-inline-edit-input-error"
            : "ge-inline-edit-input-valid",
        ].join(" ")}
      />
      {edit.error ? (
        <div
          role="alert"
          className="ge-inline-edit-error absolute top-full left-1/2 mt-1 max-w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 text-center"
        >
          {messages.canvas.inlineEditErrors[edit.error]}
        </div>
      ) : null}
    </form>
  );
}

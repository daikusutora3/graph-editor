"use client";

import {
  memo,
  useMemo,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import { cn } from "@/lib/utils";
import type { LineRange } from "../../io/tikz/tikz-lines";

// Limit the number of DOM rows when a whole TeX file is pasted.
export const MAX_WRAPPED_LINES = 8_192;

/** Keep the same textarea mounted when switching between the two gutters. */
export function TikzLineLayout({
  children,
  lineCount,
  problemLines,
  ref,
  selectedLines,
  text,
  wrap,
}: {
  children: ReactNode;
  lineCount: number;
  problemLines: LineRange | null;
  ref: Ref<HTMLDivElement>;
  selectedLines: LineRange[];
  text: string;
  wrap: boolean;
}) {
  return (
    <div
      className="relative -mt-[var(--ge-setup-height,0px)] flex min-h-[calc((var(--ge-code-lines)+1)*1lh)] shrink-0 grow"
      style={{ "--ge-code-lines": lineCount } as CSSProperties}
    >
      {wrap ? (
        <div aria-hidden="true" className="invisible min-w-9 px-2">
          {lineCount}
        </div>
      ) : (
        <>
          {selectedLines.map((lines) => (
            <LineBand key={lines.first} lines={lines} tone="selected" />
          ))}
          {problemLines ? <LineBand lines={problemLines} tone="error" /> : null}
          <LineNumbers count={lineCount} />
        </>
      )}
      <div className="relative min-w-0 flex-1 border-l border-[var(--hair)]">
        {wrap ? (
          <WrappedLines
            ref={ref}
            text={text}
            selected={selectedLines}
            problem={problemLines}
          />
        ) : null}
        {children}
      </div>
    </div>
  );
}

/**
 * The browser lays out the same text in the same width for the gutter.
 * Keep the textarea in charge of painting, caret placement, IME and undo.
 */
const WrappedLines = memo(function WrappedLines({
  ref,
  text,
  selected,
  problem,
}: {
  ref: Ref<HTMLDivElement>;
  text: string;
  selected: LineRange[];
  problem: LineRange | null;
}) {
  const lines = useMemo(
    () =>
      text.split("\n").map((value, index) => ({ value, number: index + 1 })),
    [text],
  );
  const highlights = new Set<number>();
  for (const { first, last } of selected)
    for (let index = first; index <= last; index++) highlights.add(index);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      dir="ltr"
      translate="no"
      className="pointer-events-none pb-[1lh] select-none"
    >
      {lines.map(({ value, number }) => {
        const index = number - 1;
        const error =
          problem && index >= problem.first && index <= problem.last;
        return (
          <WrappedLine
            key={number}
            number={number}
            value={value}
            tone={
              error ? "error" : highlights.has(index) ? "selected" : undefined
            }
          />
        );
      })}
    </div>
  );
});

const WrappedLine = memo(function WrappedLine({
  number,
  value,
  tone,
}: {
  number: number;
  value: string;
  tone?: "error" | "selected";
}) {
  const error = tone === "error";
  const active = tone === "selected";
  return (
    <div
      data-tikz-lines={tone}
      className={cn(
        "relative min-h-[1lh] px-2.5",
        error ? "bg-[var(--danger-fill)]" : active && "bg-[var(--accent-fill)]",
      )}
    >
      <span
        className={cn(
          "absolute top-0 right-full px-2",
          error
            ? "text-[var(--danger)]"
            : active
              ? "text-[var(--accent-text)]"
              : "text-[var(--muted)]",
        )}
      >
        {number}
      </span>
      <span className="ge-code-wrap invisible block">{value}</span>
    </div>
  );
});

/** Colors whole lines behind the text. */
function LineBand({
  lines: { first, last },
  tone,
}: {
  lines: LineRange;
  tone: "selected" | "error";
}) {
  return (
    <div
      aria-hidden="true"
      data-tikz-lines={tone}
      className={cn(
        "absolute inset-x-0",
        tone === "error"
          ? "bg-[var(--danger-fill)]"
          : "bg-[var(--accent-fill)]",
      )}
      style={{ top: `${first}lh`, height: `${last - first + 1}lh` }}
    />
  );
}

const LineNumbers = memo(function LineNumbers({ count }: { count: number }) {
  return (
    <div
      aria-hidden="true"
      className="relative min-w-9 px-2 text-right whitespace-pre text-[var(--muted)] tabular-nums select-none"
    >
      {Array.from({ length: count }, (_, index) => index + 1).join("\n")}
    </div>
  );
});

"use client";
import { Fragment, useState, useSyncExternalStore } from "react";
import { ArticleDiagram, type Example } from "./ExampleDiagram";
import type { ReactNode } from "react";
import { reading } from "./reading";
import { cn } from "@/lib/utils";
import styles from "./ContentExample.module.css";
import { ContentCopyButton } from "./ContentCopyButton";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;
export function ContentExample({
  input,
  title,
  labels,
  children,
  caption,
  diagram,
  matrix,
  extraLoop,
  hint,
}: {
  input: string;
  title: string;
  labels: {
    input: string;
    result: string;
    copy: string;
    copySuccess: string;
    copyFailure: string;
  };
  children?: ReactNode;
  diagram?: Example;
  matrix?: boolean;
  extraLoop?: string;
  hint?: string;
  caption?: string;
}) {
  const ready = useSyncExternalStore(subscribe, client, server);
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const row = hover ?? selected;
  return (
    <div
      className={cn(
        "mt-4 grid min-w-0 overflow-hidden rounded-xl border border-[var(--line)] @min-[32rem]/reading:grid-cols-2",
        styles.example,
      )}
    >
      <div className={cn(styles.input, "min-w-0 bg-[var(--fill)] px-4 pb-4")}>
        <div
          className={cn(
            styles.header,
            "flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5",
          )}
        >
          <p className={reading.label}>{labels.input}</p>
          <ContentCopyButton
            text={input}
            title={title}
            labels={{
              copy: labels.copy,
              copySuccess: labels.copySuccess,
              copyFailure: labels.copyFailure,
            }}
          />
        </div>
        <pre className={reading.exampleCode} translate="no">
          <code
            onMouseLeave={() => setHover(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSelected(null);
                setHover(null);
              }
            }}
          >
            {diagram && ready
              ? Array.from(input.matchAll(/^.*$/gm), (match, i) => {
                  const line = match[0];
                  const header = i === 0 && !matrix && !extraLoop;
                  return (
                    <Fragment key={match.index}>
                      {i > 0 ? "\n" : null}
                      {header ? (
                        <span
                          className="px-2"
                          onMouseEnter={() => setHover(null)}
                        >
                          {line}
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={selected === i}
                          className={cn(
                            "ge-focus ge-focus-inset inline-block w-full cursor-pointer rounded-md px-2 text-left font-mono select-text",
                            row === i && reading.activeLine,
                          )}
                          onMouseEnter={() => setHover(i)}
                          onFocus={() => setHover(i)}
                          onBlur={() => setHover(null)}
                          onClick={() => {
                            setSelected(selected === i ? null : i);
                            setHover(null);
                          }}
                        >
                          {line}
                        </button>
                      )}
                    </Fragment>
                  );
                })
              : input}
          </code>
        </pre>
        {hint ? (
          <p className={cn(reading.caption, styles.hint, "mt-3")}>{hint}</p>
        ) : null}
      </div>
      <figure className="min-w-0 border-t border-[var(--line)] bg-[var(--panel-solid)] px-4 pt-1.5 pb-4 @min-[32rem]/reading:border-t-0 @min-[32rem]/reading:border-l">
        <p
          className={cn(
            reading.label,
            diagram && styles.diagramLabel,
            "flex min-h-11 items-center",
          )}
        >
          {labels.result}
        </p>
        <div className={cn(styles.drawing, "flex items-center justify-center")}>
          {diagram ? (
            <ArticleDiagram
              example={diagram}
              matrix={matrix}
              row={row}
              extraLoop={extraLoop}
            />
          ) : (
            children
          )}
        </div>
        {caption ? (
          <figcaption className={cn("mt-3", reading.caption)}>
            {caption}
          </figcaption>
        ) : null}
      </figure>
    </div>
  );
}

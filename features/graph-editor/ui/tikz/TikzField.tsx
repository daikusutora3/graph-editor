"use client";

import { useAtomValue, useSetAtom, useStore } from "jotai";
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
} from "react";

import { cn } from "@/lib/utils";

import {
  replaceFieldText,
  typeIntoField,
} from "../../adapters/browser/text-field";
import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import {
  countLines,
  findSelectedLines,
  lineAt,
  type LineRange,
} from "../../io/tikz/tikz-lines";
import { changedRange } from "../../io/tikz/tikz-draft";
import type { SourceRange } from "../../io/tikz/tikz-source";
import { selectionAtom } from "../../shell/state/editor-atoms";
import { resolveGraphEditorShortcut } from "../../shell/state/editor-shortcuts";
import { redoAtom, undoAtom } from "../../shell/state/history-atoms";
import {
  tikzSessionAtom,
  tikzTextAtom,
  typeTikzAtom,
} from "../../shell/state/tikz-atoms";

export type TikzFieldHandle = {
  /** Selects a part of the text and scrolls to it. */
  select: (range: SourceRange) => void;
  /** Goes back to a text in a way that undo in the field can take back. */
  restore: (text: string) => void;
};

/** Lines kept between a line that is scrolled to and the edge of the field. */
const REVEAL_MARGIN_LINES = 2;

/**
 * The TikZ text as a code field. The browser owns what is in the field, so that
 * input methods and undo keep working; the text of the graph is only written
 * into it where the two differ.
 */
export function TikzField({
  errorId,
  problem,
  ref,
  onFocusChange,
  onType,
}: {
  /** The message about `problem`. */
  errorId: string;
  problem: SourceRange | null;
  ref: Ref<TikzFieldHandle>;
  onFocusChange: (focused: boolean) => void;
  onType: () => void;
}) {
  const { locale } = useI18n();
  const copy = tikzCopy[locale];
  const store = useStore();
  const text = useAtomValue(tikzTextAtom);
  const session = useAtomValue(tikzSessionAtom);
  const selection = useAtomValue(selectionAtom);
  const type = useSetAtom(typeTikzAtom);
  const undo = useSetAtom(undoAtom);
  const redo = useSetAtom(redoAtom);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [lineCount, setLineCount] = useState(1);
  /** What the field held when the graph last heard about it. */
  const reportedRef = useRef("");
  /** The text last written into the field, which the browser cannot undo. */
  const writtenRef = useRef("");
  const undoneRef = useRef(0);
  const composingRef = useRef(false);

  const reveal = useCallback(({ first, last }: LineRange) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const { lineHeight, paddingTop } = getComputedStyle(scroller);
    const height = parseFloat(lineHeight);
    const top = parseFloat(paddingTop) + first * height;
    const bottom = top + (last - first + 1) * height;
    const margin = REVEAL_MARGIN_LINES * height;
    const { clientHeight, scrollTop } = scroller;
    if (top < scrollTop) scroller.scrollTop = top - margin;
    else if (bottom > scrollTop + clientHeight)
      scroller.scrollTop = Math.min(
        top - margin,
        bottom + margin - clientHeight,
      );
  }, []);

  const write = useCallback((next: string | null) => {
    const field = fieldRef.current;
    if (!field || next === null || composingRef.current) return;
    if (field.value !== next) {
      const scroller = scrollerRef.current;
      const height =
        scroller && parseFloat(getComputedStyle(scroller).lineHeight);
      const shift = replaceFieldText(
        field,
        next,
        height ? Math.floor(scroller.scrollTop / height) : 0,
      );
      setLineCount(countLines(next));
      if (height && shift) scroller.scrollTop += shift * height;
      writtenRef.current = next;
      undoneRef.current = 0;
    }
    reportedRef.current = next;
  }, []);

  useLayoutEffect(() => write(text), [text, write]);

  const report = () => {
    const field = fieldRef.current;
    if (!field || composingRef.current) return;
    const { value } = field;
    type(value, reportedRef.current);
    reportedRef.current = value;
    // The graph may have changed since, which adds to what has been typed.
    write(store.get(tikzTextAtom));
  };

  const handleInput = (inputType: string | undefined) => {
    const field = fieldRef.current;
    if (!field) return;
    undoneRef.current =
      inputType === "historyUndo"
        ? undoneRef.current + 1
        : inputType === "historyRedo"
          ? Math.max(0, undoneRef.current - 1)
          : 0;
    setLineCount(countLines(field.value));
    onType();
    report();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const field = event.currentTarget;
    const shortcut = resolveGraphEditorShortcut(event.nativeEvent)?.type;
    // Where the browser has nothing left to undo, the history of the graph
    // goes on from there.
    if (shortcut === "undo" && field.value === writtenRef.current) {
      event.preventDefault();
      undo();
    } else if (shortcut === "redo" && undoneRef.current === 0) {
      event.preventDefault();
      redo();
    } else if (isLineBreak(event.nativeEvent)) {
      const { selectionEnd, selectionStart, value } = field;
      const indent = readIndent(value.slice(0, selectionStart));
      if (!indent) return;
      event.preventDefault();
      typeIntoField(field, selectionStart, selectionEnd, `\n${indent}`);
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      select: ({ start, end }) => {
        const field = fieldRef.current;
        if (!field) return;
        // Taking the focus anew makes the browser scroll sideways as well.
        field.blur();
        field.setSelectionRange(start, end);
        field.focus({ preventScroll: true });
        const line = lineAt(field.value, start);
        reveal({ first: line, last: line });
      },
      restore: (next) => {
        const field = fieldRef.current;
        if (!field) return;
        const { value } = field;
        const [start, end] = changedRange(value, next);
        field.focus({ preventScroll: true });
        typeIntoField(
          field,
          start,
          end,
          next.slice(start, next.length - (value.length - end)),
        );
        field.scrollLeft = 0;
      },
    }),
    [reveal],
  );

  const revealCaret = useCallback(() => {
    const field = fieldRef.current;
    if (!field || document.activeElement !== field) return;
    const line = lineAt(field.value, field.selectionEnd);
    reveal({ first: line, last: line });
  }, [reveal]);

  // Text that was pasted ends in lines that the field did not have before.
  useLayoutEffect(revealCaret, [lineCount, revealCaret]);

  // A message or the on-screen keyboard takes room away at the bottom.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let height = scroller.clientHeight;
    const observer = new ResizeObserver(() => {
      const isShorter = scroller.clientHeight < height;
      height = scroller.clientHeight;
      if (isShorter) revealCaret();
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [revealCaret]);

  const selectedLines = useMemo(
    () =>
      session && text !== null
        ? findSelectedLines(session.document, selection, text)
        : [],
    [selection, session, text],
  );
  const firstSelected = selectedLines[0];
  const revealed =
    firstSelected && `${firstSelected.first}-${firstSelected.last}`;
  useEffect(() => {
    const field = fieldRef.current;
    if (!revealed || !field || document.activeElement === field) return;
    const [first, last] = revealed.split("-").map(Number) as [number, number];
    field.scrollLeft = 0;
    reveal({ first, last });
  }, [reveal, revealed, selection]);

  const problemLines = useMemo(() => {
    if (!problem || text === null) return null;
    const first = lineAt(text, problem.start);
    return { first, last: Math.max(first, lineAt(text, problem.end)) };
  }, [problem, text]);

  return (
    <div
      ref={scrollerRef}
      className="ge-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto py-2 font-mono text-control leading-5 touch:text-base touch:leading-6"
    >
      <div
        className="relative flex min-h-[calc((var(--ge-code-lines)+1)*1lh)] shrink-0 grow"
        style={{ "--ge-code-lines": lineCount } as CSSProperties}
      >
        {selectedLines.map((lines) => (
          <LineBand key={lines.first} lines={lines} tone="selected" />
        ))}
        {problemLines ? <LineBand lines={problemLines} tone="error" /> : null}
        <LineNumbers count={lineCount} />
        <div className="relative min-w-0 flex-1 border-l border-[var(--hair)]">
          <textarea
            ref={fieldRef}
            aria-label={copy.sourceAria}
            aria-describedby={problem ? errorId : undefined}
            aria-invalid={problem !== null}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="ge-scrollbar ge-code-field absolute inset-0 block size-full resize-none overflow-x-auto overflow-y-hidden bg-transparent px-2.5 whitespace-pre text-[var(--text)] tabular-nums outline-none"
            dir="ltr"
            name="tikz-source"
            readOnly={text === null}
            spellCheck={false}
            translate="no"
            wrap="off"
            onBlur={() => onFocusChange(false)}
            onCompositionEnd={() => {
              composingRef.current = false;
              report();
            }}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onFocus={() => onFocusChange(true)}
            onInput={(event) =>
              handleInput((event.nativeEvent as InputEvent).inputType)
            }
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>
    </div>
  );
}

/** Whether Enter breaks the line, instead of ending a word being composed. */
function isLineBreak(event: globalThis.KeyboardEvent) {
  return (
    event.key === "Enter" &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
  );
}

function readIndent(textBefore: string) {
  return /[ \t]*/.exec(textBefore.slice(textBefore.lastIndexOf("\n") + 1))![0];
}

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

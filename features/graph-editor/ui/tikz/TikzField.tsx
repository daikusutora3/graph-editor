"use client";

import { useAtomValue, useSetAtom, useStore } from "jotai";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/controls";

import {
  fieldHistory,
  insertTikzSymbol,
  replaceFieldText,
  typeIntoField,
  type FieldHistory,
  type TikzSymbol,
} from "../../adapters/browser/text-field";
import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import {
  countLines,
  findSelectedLines,
  findTikzTarget,
  lineAt,
  type LineRange,
} from "../../io/tikz/tikz-lines";
import { changedRange } from "../../io/tikz/tikz-draft";
import { tikzSetupEnd } from "../../io/tikz/tikz-output";
import type { SourceRange } from "../../io/tikz/tikz-source";
import { editorModeAtom, selectionAtom } from "../../shell/state/editor-atoms";
import { selectionForTarget } from "../../shell/state/editor-selection";
import { resolveGraphEditorShortcut } from "../../shell/state/editor-shortcuts";
import { redoAtom, undoAtom } from "../../shell/state/history-atoms";
import {
  tikzCurrentTextAtom,
  tikzLineCountAtom,
  tikzSessionAtom,
  tikzTextAtom,
  typeTikzAtom,
} from "../../shell/state/tikz-atoms";
import { MAX_WRAPPED_LINES, TikzLineLayout } from "./TikzLineLayout";

export type TikzFieldHandle = {
  insert: (symbol: TikzSymbol) => void;
  blur: () => void;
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
  wrap: wrapRequested,
  onFocusChange,
  onHistoryChange,
  onType,
}: {
  /** The message about `problem`. */
  errorId: string;
  problem: SourceRange | null;
  ref: Ref<TikzFieldHandle>;
  wrap: boolean;
  onFocusChange: (focused: boolean) => void;
  onHistoryChange?: (history: FieldHistory) => void;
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
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const [fieldText, setFieldText] = useState(() => text ?? "");
  // During composition the native field can be ahead of the session.
  const sourceLines = useAtomValue(tikzLineCountAtom);
  const lineCount = useMemo(
    () => (fieldText === text ? sourceLines : countLines(fieldText)),
    [fieldText, text, sourceLines],
  );
  const wrap = wrapRequested && lineCount <= MAX_WRAPPED_LINES;
  const [expanded, setExpanded] = useState(false);
  const picture = session?.document.picture;
  const setup = useMemo(
    () =>
      picture
        ? picture.text.slice(0, tikzSetupEnd(picture)).replaceAll("\r\n", "\n")
        : "",
    [picture],
  );
  const setupLines =
    setup && fieldText.startsWith(setup) ? countLines(setup) - 1 : 0;
  const folded = !expanded && setupLines > 0;
  const Chevron = folded ? ChevronRight : ChevronDown;
  /** What the field held when the graph last heard about it. */
  const reportedRef = useRef("");
  /** The text last written into the field, which the browser cannot undo. */
  const writtenRef = useRef("");
  const undoneRef = useRef(0);
  const composingRef = useRef(false);

  const reveal = useCallback(({ first, last }: LineRange) => {
    const scroller = scrollerRef.current;
    if (!scroller?.clientHeight) return;
    const height = parseFloat(getComputedStyle(scroller).lineHeight);
    const origin = (scroller.firstElementChild as HTMLElement).offsetTop;
    const rows = rowsRef.current?.children;
    const start = rows?.[first] as HTMLElement | undefined;
    const end = rows?.[last] as HTMLElement | undefined;
    const top = origin + (start?.offsetTop ?? first * height);
    const bottom =
      origin + (end ? end.offsetTop + end.offsetHeight : (last + 1) * height);
    const margin = REVEAL_MARGIN_LINES * height;
    const { clientHeight, scrollTop } = scroller;
    if (top < scrollTop) scroller.scrollTop = top - margin;
    else if (bottom > scrollTop + clientHeight)
      scroller.scrollTop = Math.min(
        top - margin,
        bottom + margin - clientHeight,
      );
  }, []);

  const write = useCallback(
    (next: string | null) => {
      const field = fieldRef.current;
      if (!field || next === null || composingRef.current) return;
      const value = next.replaceAll("\r\n", "\n");
      if (field.value !== value) {
        const scroller = scrollerRef.current;
        const height =
          scroller && parseFloat(getComputedStyle(scroller).lineHeight);
        const shift = replaceFieldText(
          field,
          value,
          height ? Math.floor(scroller.scrollTop / height) : 0,
        );
        setFieldText(value);
        if (height && shift) scroller.scrollTop += shift * height;
        writtenRef.current = value;
        undoneRef.current = 0;
        onHistoryChange?.({});
      }
      reportedRef.current = next;
    },
    [onHistoryChange],
  );

  useLayoutEffect(() => write(text), [text, write]);

  // Clip the header above the scrollport. The field still contains the whole
  // source, including the setup, so native undo and all source ranges survive.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (!folded) {
      scroller.style.removeProperty("--ge-setup-height");
      return;
    }
    const first = rowsRef.current?.children[setupLines] as
      HTMLElement | undefined;
    const clip = () => {
      scroller.style.setProperty(
        "--ge-setup-height",
        first ? `${first.offsetTop}px` : `${setupLines}lh`,
      );
    };
    clip();
    if (!first) return;
    const observer = new ResizeObserver(clip);
    observer.observe(scroller);
    // A change in the height of a wrapped definition moves the first line.
    for (let i = 0; i < setupLines; i++)
      observer.observe(rowsRef.current!.children[i]!);
    return () => observer.disconnect();
  }, [folded, setupLines, wrap, setup]);

  // When explicitly opening the setup, show its first line even if the
  // selected node is far down the page.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller && document.activeElement !== fieldRef.current)
      scroller.scrollTo(0, 0);
  }, [folded]);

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
    setFieldText(field.value);
    onHistoryChange?.(
      fieldHistory(field, writtenRef.current, undoneRef.current),
    );
    onType();
    report();
  };

  // Only deliberate caret moves change the selection. Typing, text selections,
  // IME composition and a graph update must leave the canvas alone.
  const selectAtCaret = () => {
    const field = fieldRef.current;
    if (
      !field ||
      composingRef.current ||
      field.selectionStart !== field.selectionEnd ||
      store.get(editorModeAtom) !== "select"
    )
      return;
    const current = store.get(tikzSessionAtom);
    const source = store.get(tikzCurrentTextAtom);
    if (
      !current ||
      current.draft ||
      !source ||
      source.replaceAll("\r\n", "\n") !== field.value
    )
      return;
    // Textareas normalize CRLF, while an imported file retains its line endings.
    const position =
      source === field.value
        ? field.selectionStart
        : sourcePosition(source, field.selectionStart);
    const target = findTikzTarget(current.document, position);
    if (!target) return;
    const { nodeIds, edgeIds } = store.get(selectionAtom);
    if (
      nodeIds.length + edgeIds.length === 1 &&
      (target.kind === "node"
        ? nodeIds[0] === target.nodeId
        : edgeIds[0] === target.edgeId)
    )
      return;
    store.set(
      selectionAtom,
      selectionForTarget(target, { nodeIds, edgeIds }, "replace"),
    );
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
      insert: (symbol) => {
        const field = fieldRef.current;
        if (!field || field.readOnly || composingRef.current) return;
        field.focus({ preventScroll: true });
        insertTikzSymbol(field, symbol);
      },
      blur: () => fieldRef.current?.blur(),
      select: ({ start, end }) => {
        const field = fieldRef.current;
        if (!field) return;
        // Taking the focus anew makes the browser scroll sideways as well.
        field.blur();
        const source = reportedRef.current;
        const inField = (position: number) =>
          source.includes("\r\n")
            ? source.slice(0, position).replaceAll("\r\n", "\n").length
            : position;
        if (folded && inField(start) < setup.length) setExpanded(true);
        field.focus({ preventScroll: true });
        field.setSelectionRange(inField(start), inField(end));
        const line = lineAt(source, start);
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
    [reveal, folded, setup],
  );

  const revealCaret = useCallback(() => {
    const field = fieldRef.current;
    if (!field || document.activeElement !== field) return;
    const line = lineAt(field.value, field.selectionEnd);
    reveal({ first: line, last: line });
  }, [reveal]);

  // Text that was pasted ends in lines that the field did not have before.
  useLayoutEffect(revealCaret, [lineCount, revealCaret, wrap, folded]);

  const selectedLines = useMemo(
    () =>
      session && text !== null
        ? findSelectedLines(session.document, selection, text)
        : [],
    [selection, session, text],
  );
  const { first, last } = selectedLines[0] ?? {};
  const revealSelection = useCallback(() => {
    const field = fieldRef.current;
    if (
      first == null ||
      last == null ||
      !field ||
      document.activeElement === field
    )
      return;
    field.scrollLeft = 0;
    reveal({ first, last });
  }, [first, last, reveal]);
  useEffect(revealSelection, [lineCount, revealSelection, selection, wrap]);

  // A message, the keyboard or a narrower window may hide the active line.
  const revealAfterResize = useEffectEvent(() => {
    if (document.activeElement === fieldRef.current) revealCaret();
    else revealSelection();
  });
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let { clientHeight, clientWidth } = scroller;
    const observer = new ResizeObserver(() => {
      if (
        scroller.clientHeight < clientHeight ||
        scroller.clientWidth !== clientWidth
      )
        revealAfterResize();
      ({ clientHeight, clientWidth } = scroller);
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const problemLines = useMemo(() => {
    if (!problem || text === null) return null;
    const start = lineAt(text, problem.start);
    return { first: start, last: Math.max(start, lineAt(text, problem.end)) };
  }, [problem, text]);

  return (
    <>
      {setupLines ? (
        <Button
          size="sm"
          variant="secondary"
          data-tikz-setup
          className="mt-1.5 mb-1 ml-4 max-w-[calc(100%-2rem)] self-start"
          aria-expanded={!folded}
          onClick={() => setExpanded(folded)}
        >
          <Chevron className="size-3.5" aria-hidden="true" />
          {folded ? copy.showSetup(setupLines) : copy.hideSetup(setupLines)}
        </Button>
      ) : null}
      <div
        ref={scrollerRef}
        className={cn(
          "ge-scrollbar relative flex min-h-0 flex-1 flex-col overflow-y-auto pb-2 font-mono text-control leading-5 tabular-nums [overflow-anchor:none] touch:text-base touch:leading-6",
          !folded && "pt-2",
        )}
      >
        <TikzLineLayout
          ref={rowsRef}
          text={fieldText}
          lineCount={lineCount}
          selectedLines={selectedLines}
          problemLines={problemLines}
          wrap={wrap}
        >
          <textarea
            ref={fieldRef}
            aria-label={copy.sourceAria}
            aria-describedby={problem ? errorId : undefined}
            aria-invalid={problem !== null}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className={cn(
              "ge-scrollbar ge-code-field absolute inset-0 block size-full resize-none overflow-y-hidden bg-transparent px-2.5 text-[var(--text)] outline-none",
              wrap
                ? "ge-code-wrap overflow-x-hidden"
                : "overflow-x-auto whitespace-pre",
            )}
            dir="ltr"
            name="tikz-source"
            readOnly={text === null}
            spellCheck={false}
            translate="no"
            wrap={wrap ? "soft" : "off"}
            onClick={selectAtCaret}
            onKeyUp={(event) => {
              if (
                !event.nativeEvent.isComposing &&
                /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(
                  event.key,
                )
              )
                selectAtCaret();
            }}
            onBlur={() => onFocusChange(false)}
            onCompositionEnd={() => {
              composingRef.current = false;
              report();
            }}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onFocus={(event) => {
              const field = event.currentTarget;
              if (folded && field.selectionEnd < setup.length)
                field.setSelectionRange(setup.length, setup.length);
              onHistoryChange?.(
                fieldHistory(field, writtenRef.current, undoneRef.current),
              );
              onFocusChange(true);
            }}
            onSelect={(event) => {
              if (folded && event.currentTarget.selectionStart < setup.length)
                setExpanded(true);
            }}
            onInput={(event) =>
              handleInput((event.nativeEvent as InputEvent).inputType)
            }
            onKeyDown={handleKeyDown}
          />
        </TikzLineLayout>
      </div>
    </>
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

function sourcePosition(text: string, caret: number) {
  for (
    let i = text.indexOf("\r\n");
    i >= 0 && i < caret;
    i = text.indexOf("\r\n", i + 2)
  )
    caret++;
  return caret;
}

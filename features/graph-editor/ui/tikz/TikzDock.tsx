"use client";

import { useAtom, useAtomValue, useStore } from "jotai";
import {
  ArrowDown,
  Check,
  CircleAlert,
  Download,
  Info,
  WrapText,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  Button,
  IconButton,
  PanelActions,
  Segment,
} from "@/components/ui/controls";
import { surface, textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

import { downloadGraphText } from "../../adapters/browser/file-actions";
import type { FieldHistory } from "../../adapters/browser/text-field";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import { shortcutKeys } from "../../i18n/shortcuts";
import { tikzCopy } from "../../i18n/tikz-copy";
import { countLines, lineAt } from "../../io/tikz/tikz-lines";
import { tikzOutput } from "../../io/tikz/tikz-output";
import type { TikzProblem } from "../../io/tikz/tikz-picture";
import type { SourceRange } from "../../io/tikz/tikz-source";
import { graphIsEmptyAtom } from "../../shell/state/graph-atoms";
import { editorViewAtom } from "../../shell/state/editor-atoms";
import {
  tikzCurrentTextAtom,
  tikzLoadFailedAtom,
  tikzRetryAtom,
  tikzSessionAtom,
} from "../../shell/state/tikz-atoms";
import { PanelHeader } from "../chrome/PanelHeader";
import { HistoryButtons } from "../chrome/ToolbarButtons";
import { useShortcutPlatform } from "../hooks/shortcut-platform";
import { TikzCopyButton } from "./TikzCopyButton";
import { TikzField, type TikzFieldHandle } from "./TikzField";
import { MAX_WRAPPED_LINES } from "./TikzLineLayout";
import { TikzResizeHandle } from "./TikzResizeHandle";
import { TikzSymbols } from "./TikzSymbols";

/** Half-typed text is no mistake yet, so messages wait for a pause. */
const PAUSE_MS = 1000;

/** What the row below the code says. A limit has no place in the text. */
type Message = {
  kind: "problem" | "limit" | "notices" | "empty";
  text: string;
};

/** On phones, switching to the graph keeps the text field and its undo history. */
export function TikzDock({
  mobile,
  onClose,
  onFileError,
}: {
  mobile: boolean;
  onClose: () => void;
  onFileError: (message: string) => void;
}) {
  const { locale, messages } = useI18n();
  const copy = tikzCopy[locale];
  const errorId = useId();
  const store = useStore();
  const [view, setView] = useAtom(editorViewAtom);
  const graphTab = mobile && view === "tikz-graph";
  const session = useAtomValue(tikzSessionAtom);
  const currentText = useAtomValue(tikzCurrentTextAtom);
  const current = currentText !== null;
  const loadFailed = useAtomValue(tikzLoadFailedAtom);
  const isEmpty = useAtomValue(graphIsEmptyAtom);
  const fieldRef = useRef<TikzFieldHandle | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [history, setHistory] = useState<FieldHistory>({});
  const [wrap, setWrap] = useState(true);
  const keys = shortcutKeys[useShortcutPlatform()];
  const { isTyping, onType, onLeave } = useTyping();
  const draft = session?.draft;
  const picture = session?.document.picture;
  const output = useMemo(
    () => (picture ? tikzOutput(picture) : null),
    [picture],
  );
  const source = draft?.text ?? picture?.text ?? "";
  const canWrap = useMemo(
    () => countLines(source) <= MAX_WRAPPED_LINES,
    [source],
  );
  const problems = isTyping ? null : draft?.problems;
  const notices = draft ? null : picture?.notices;
  // A fresh parse has fresh ranges, so start at its first item again.
  const [chosen, setChosen] = useState<SourceRange | null>(null);
  const entries: readonly SourceRange[] = problems ?? notices ?? [];
  const index = chosen ? Math.max(0, entries.indexOf(chosen)) : 0;
  const problem = problems?.[index] ?? null;
  const notice = notices?.[index];
  // A limit is about the whole text, not about one of its lines.
  const isLocated = problem !== null && problem.end > 0;
  const describe = (): Message | null => {
    if (problem && draft) {
      const text = copy.problem[problem.code](problem.detail);
      return isLocated
        ? {
            kind: "problem",
            text: copy.line(lineAt(draft.text, problem.start) + 1, text),
          }
        : { kind: "limit", text };
    }
    if (notice && picture)
      return {
        kind: "notices",
        text: copy.line(
          lineAt(picture.text, notice.start) + 1,
          copy.notice[notice.code],
        ),
      };
    return current && isEmpty ? { kind: "empty", text: copy.emptyNote } : null;
  };
  const latest = describe();
  const message = useSettledMessage(
    latest,
    Boolean(draft) && (isTyping || !draft?.problems),
  );
  const isError = message?.kind === "problem" || message?.kind === "limit";
  const saveLabel = draft
    ? copy.saveDraft
    : output?.document
      ? copy.saveDocument
      : messages.chrome.saveAs("tex");
  const save = () => {
    const text = store.get(tikzCurrentTextAtom);
    if (!text) return;
    try {
      downloadGraphText(text, "tikz");
    } catch {
      onFileError(copy.saveFailure);
    }
  };

  const showEntry = (at: number) => {
    const entry = entries[at];
    if (!entry) return;
    setChosen(entry);
    const issue = problems?.[at];
    if (issue?.end !== 0)
      fieldRef.current?.select(issue ? placeToFix(issue) : entry);
  };
  const discard = () => {
    const document = store.get(tikzSessionAtom)?.document;
    if (document) fieldRef.current?.restore(document.picture.text);
  };

  const actions = (
    <>
      <Button
        aria-label={saveLabel}
        aria-keyshortcuts="Control+S Meta+S"
        disabled={!currentText}
        size={mobile ? "lg" : "md"}
        variant={mobile ? "secondary" : "ghost"}
        wrap={mobile}
        tooltip={keys ? `${saveLabel} (${keys.mod}S)` : undefined}
        onClick={save}
      >
        <Download className="size-4 shrink-0" aria-hidden="true" />
        {saveLabel}
      </Button>
      <TikzCopyButton
        text={currentText}
        figure={output?.figure}
        draft={!!draft}
        mobile={mobile}
        onFailed={onFileError}
      />
    </>
  );

  const status = loadFailed ? null : !current || (draft && !problem) ? (
    copy.applying
  ) : problem ? (
    <span className="text-[var(--danger)]">
      {graphTab ? copy.unapplied : copy.draft}
    </span>
  ) : notice ? (
    copy.partial
  ) : (
    <>
      <Check
        className="size-3.5 shrink-0 text-[var(--success-text)]"
        aria-hidden="true"
      />
      {copy.applied}
    </>
  );
  const wrapButton = canWrap ? (
    <Button
      size="sm"
      active={wrap}
      aria-label={copy.wrap}
      aria-pressed={wrap}
      layout={mobile ? "stacked" : "inline"}
      onClick={() => setWrap(!wrap)}
    >
      <WrapText
        className={mobile ? "size-icon-lg" : "size-4"}
        aria-hidden="true"
      />
      <span className={mobile ? "@max-[359px]/editor:hidden" : undefined}>
        {copy.wrap}
      </span>
    </Button>
  ) : null;

  return (
    <section
      // Marks what takes room away from the canvas, which it covers on phones.
      data-editor-dock={mobile ? undefined : ""}
      data-tikz-graph-toolbar={graphTab ? "" : undefined}
      aria-label={copy.title}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          event.altKey ||
          event.shiftKey
        )
          return;
        if (event.metaKey || event.ctrlKey) {
          if (event.key.toLowerCase() !== "s") return;
          event.preventDefault();
          if (!event.repeat) save();
        } else if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        surface.floating,
        "ge-code-panel ge-fade-in absolute top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] z-[65] flex flex-col overflow-hidden rounded-xl",
        mobile
          ? cn("inset-x-3", !graphTab && "bottom-3")
          : "bottom-4 left-4 w-[var(--ge-dock-width)]",
      )}
    >
      {mobile ? (
        <div
          // Don't let the keyboard move the tapped control before its click.
          onPointerDown={(event) => {
            if (isFocused) event.preventDefault();
          }}
          className={cn(
            "flex shrink-0 items-center p-1",
            !graphTab && "border-b border-[var(--hair)]",
          )}
        >
          <div className="mr-auto max-w-32 min-w-24 flex-1">
            <Segment
              label={copy.view}
              options={[
                { value: "tikz-graph", label: copy.graph },
                { value: "tikz", label: copy.title },
              ]}
              value={graphTab ? "tikz-graph" : "tikz"}
              onChange={(next) => {
                if (next === "tikz-graph") fieldRef.current?.blur();
                setView(next);
              }}
            />
          </div>
          {graphTab ? (
            <span
              className={cn(
                textStyle.note,
                "flex min-w-0 items-center gap-1 px-2",
              )}
            >
              {status}
            </span>
          ) : (
            <>
              <HistoryButtons field={isFocused ? history : undefined} />
              {wrapButton}
            </>
          )}
          <IconButton label={messages.common.close} onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      ) : (
        <PanelHeader closeKey="Esc" title={copy.title} onClose={onClose}>
          {actions}
        </PanelHeader>
      )}
      <div className={graphTab ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        {loadFailed ? (
          <div role="alert" className="flex items-center gap-3 p-3">
            {messages.common.failed}
            <Button
              variant="secondary"
              onClick={() => store.set(tikzRetryAtom)}
            >
              {integrityCopy[locale].retry}
            </Button>
          </div>
        ) : null}
        <TikzField
          ref={fieldRef}
          wrap={canWrap && wrap}
          errorId={errorId}
          problem={isLocated ? problem : null}
          onHistoryChange={mobile ? setHistory : undefined}
          onFocusChange={(focused) => {
            setIsFocused(focused);
            if (!focused) onLeave();
          }}
          onType={onType}
        />
        {message ? (
          <div
            data-tikz-status={isError ? "error" : "ok"}
            className={cn(
              "ge-scrollbar flex max-h-[35%] shrink-0 flex-wrap items-center gap-x-2 overflow-y-auto border-t border-[var(--hair)] p-1.5",
              message.kind === "empty" && "short:hidden",
            )}
          >
            {message.kind === "empty" ? (
              <p className={cn(textStyle.note, "px-2 py-1.5")}>
                {message.text}
              </p>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                wrap
                // Next to a long button, the text keeps a line of its own.
                className="min-w-0 grow basis-40 justify-start text-left"
                disabled={message.kind === "limit" || !entries.length}
                onClick={() => showEntry(index)}
              >
                {/* The icon belongs to the first line, however many there are. */}
                <span className="flex items-start gap-1.5">
                  {isError ? (
                    <CircleAlert
                      aria-hidden="true"
                      className="size-4 text-[var(--danger)]"
                    />
                  ) : (
                    <Info aria-hidden="true" className="size-4" />
                  )}
                  <span id={errorId}>{message.text}</span>
                </span>
              </Button>
            )}
            {entries.length > 1 ? (
              <Button
                size="sm"
                aria-label={`${copy.next} (${index + 1}/${entries.length})`}
                tooltip={copy.next}
                tooltipSide="top"
                onClick={() => showEntry((index + 1) % entries.length)}
              >
                {index + 1}/{entries.length}
                <ArrowDown aria-hidden="true" className="size-3.5" />
              </Button>
            ) : null}
            {isError ? (
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto"
                tooltip={copy.discardHint}
                tooltipSide="top"
                onClick={discard}
              >
                {copy.discard}
              </Button>
            ) : null}
          </div>
        ) : null}
        {mobile && isFocused ? (
          <TikzSymbols
            onInsert={(symbol) => fieldRef.current?.insert(symbol)}
            onDone={() => fieldRef.current?.blur()}
          />
        ) : (
          <div
            data-tikz-status="ok"
            className={cn(
              "flex shrink-0 gap-2 border-t border-[var(--hair)]",
              mobile
                ? "flex-col px-3 py-2.5"
                : "items-center justify-between py-1 pr-1.5 pl-4",
            )}
          >
            <span
              className={cn(
                textStyle.note,
                "flex min-w-0 items-center gap-1.5",
              )}
            >
              {status}
            </span>
            {mobile ? <PanelActions>{actions}</PanelActions> : wrapButton}
          </div>
        )}
        {/* While typing, a message must not talk over what is being typed. */}
        <p role="status" className="sr-only">
          {isFocused || !problem ? null : latest?.text}
        </p>
      </div>
      {!mobile ? <TikzResizeHandle label={copy.resize} /> : null}
    </section>
  );
}

/** A wrong word is selected, and a missing one can be typed where it belongs. */
function placeToFix({ code, detail, end, start }: TikzProblem): SourceRange {
  switch (code) {
    case "fullwidth":
    case "unexpected":
    case "unknown-node":
      return { start, end };
    case "bad-position":
      return { start: detail ? start : end, end };
    case "missing-target":
      return { start, end: start };
    default:
      return { start: end, end };
  }
}

/**
 * Keeps the last message while text is being typed or read, so that the row and
 * with it the height of the code do not change with every key.
 */
function useSettledMessage(latest: Message | null, isUnsettled: boolean) {
  const [settled, setSettled] = useState(latest);
  if (isUnsettled) return settled;
  if (settled?.kind !== latest?.kind || settled?.text !== latest?.text)
    setSettled(latest);
  return latest;
}

function useTyping() {
  const [isTyping, setIsTyping] = useState(false);
  const timeoutRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeoutRef.current), []);
  const onLeave = () => {
    window.clearTimeout(timeoutRef.current);
    setIsTyping(false);
  };
  const onType = () => {
    window.clearTimeout(timeoutRef.current);
    setIsTyping(true);
    timeoutRef.current = window.setTimeout(() => setIsTyping(false), PAUSE_MS);
  };
  return { isTyping, onType, onLeave };
}

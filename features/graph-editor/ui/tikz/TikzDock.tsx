"use client";

import { useAtomValue, useStore } from "jotai";
import { CircleAlert, Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/controls";
import { surface, textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import { lineAt } from "../../io/tikz/tikz-lines";
import type { TikzProblem } from "../../io/tikz/tikz-picture";
import type { SourceRange } from "../../io/tikz/tikz-source";
import { graphIsEmptyAtom } from "../../shell/state/graph-atoms";
import {
  tikzLoadFailedAtom,
  tikzRetryAtom,
  tikzSessionAtom,
} from "../../shell/state/tikz-atoms";
import { PanelHeader } from "../chrome/PanelHeader";
import { HistoryButtons } from "../chrome/ToolbarButtons";
import { TikzCopyButton } from "./TikzCopyButton";
import { TikzField, type TikzFieldHandle } from "./TikzField";

/** Half-typed text is no mistake yet, so messages wait for a pause. */
const PAUSE_MS = 1000;

/** What the row below the code says. A limit has no place in the text. */
type Message = {
  kind: "problem" | "limit" | "notices" | "empty";
  text: string;
};

/** The TikZ text next to the canvas, or in its place on phones. */
export function TikzDock({
  mobile,
  onClose,
  onCopyFailed,
}: {
  mobile: boolean;
  onClose: () => void;
  onCopyFailed: (message: string) => void;
}) {
  const { locale, messages } = useI18n();
  const copy = tikzCopy[locale];
  const errorId = useId();
  const store = useStore();
  const session = useAtomValue(tikzSessionAtom);
  const loadFailed = useAtomValue(tikzLoadFailedAtom);
  const isEmpty = useAtomValue(graphIsEmptyAtom);
  const fieldRef = useRef<TikzFieldHandle | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { isTyping, onType, onLeave } = useTyping();
  const noticeRef = useRef(0);

  const draft = session?.draft;
  const problem = (!isTyping && draft?.problems?.[0]) || null;
  // A limit is about the whole text, not about one of its lines.
  const isLocated = problem !== null && problem.end > 0;
  const notices = draft ? [] : (session?.document.picture.notices ?? []);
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
    if (notices.length > 0)
      return { kind: "notices", text: copy.notShown(notices.length) };
    return isEmpty ? { kind: "empty", text: copy.emptyNote } : null;
  };
  const latest = describe();
  const message = useSettledMessage(
    latest,
    Boolean(draft) && (isTyping || !draft?.problems),
  );
  const isError = message?.kind === "problem" || message?.kind === "limit";

  const showProblem = () => {
    const place = draft?.problems?.[0];
    if (place) fieldRef.current?.select(placeToFix(place));
  };
  const showNextNotice = () => {
    const notice = notices[noticeRef.current % notices.length];
    noticeRef.current += 1;
    if (notice) fieldRef.current?.select(notice);
  };
  const discard = () => {
    const document = store.get(tikzSessionAtom)?.document;
    if (document) fieldRef.current?.restore(document.picture.text);
  };

  return (
    <section
      // Marks what takes room away from the canvas, which it covers on phones.
      data-editor-dock={mobile ? undefined : ""}
      aria-label={copy.title}
      className={cn(
        surface.floating,
        "ge-code-panel ge-fade-in absolute top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] z-[65] flex flex-col overflow-hidden rounded-xl",
        mobile
          ? "inset-x-3 bottom-3"
          : "bottom-4 left-4 w-[var(--ge-dock-width)]",
      )}
    >
      <PanelHeader closeKey="T" title={copy.title} onClose={onClose}>
        {mobile ? <HistoryButtons /> : null}
        <TikzCopyButton stacked={mobile} onFailed={onCopyFailed} />
      </PanelHeader>
      {loadFailed ? (
        <div role="alert" className="flex items-center gap-3 p-3">
          {messages.common.failed}
          <Button variant="secondary" onClick={() => store.set(tikzRetryAtom)}>
            {integrityCopy[locale].retry}
          </Button>
        </div>
      ) : null}
      <TikzField
        ref={fieldRef}
        errorId={errorId}
        problem={isLocated ? problem : null}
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
            "flex shrink-0 flex-wrap items-center gap-x-2 border-t border-[var(--hair)] p-1.5",
            message.kind === "empty" && "short:hidden",
          )}
        >
          {message.kind === "empty" ? (
            <p className={cn(textStyle.note, "px-2 py-1.5")}>{message.text}</p>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              wrap
              // Next to a long button, the text keeps a line of its own.
              className="min-w-0 grow basis-40 justify-start text-left"
              disabled={message.kind === "limit"}
              onClick={isError ? showProblem : showNextNotice}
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
      {/* While typing, a message must not talk over what is being typed. */}
      <p role="status" className="sr-only">
        {isFocused || !problem ? null : latest?.text}
      </p>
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

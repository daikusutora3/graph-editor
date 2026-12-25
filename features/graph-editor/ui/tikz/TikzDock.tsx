"use client";

import { useAtomValue, useStore } from "jotai";
import { CircleAlert, Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/controls";
import { surface, textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import { lineAt } from "../../io/tikz/tikz-lines";
import type { TikzProblem } from "../../io/tikz/tikz-picture";
import type { SourceRange } from "../../io/tikz/tikz-source";
import { graphIsEmptyAtom } from "../../shell/state/graph-atoms";
import { tikzSessionAtom } from "../../shell/state/tikz-atoms";
import { TikzField, type TikzFieldHandle } from "./TikzField";

/** Half-typed text is no mistake yet, so messages wait for a pause. */
const PAUSE_MS = 1000;

/** The TikZ text next to the canvas, or in its place on phones. */
export function TikzDock({ mobile }: { mobile: boolean }) {
  const { locale } = useI18n();
  const copy = tikzCopy[locale];
  const errorId = useId();
  const store = useStore();
  const session = useAtomValue(tikzSessionAtom);
  const isEmpty = useAtomValue(graphIsEmptyAtom);
  const fieldRef = useRef<TikzFieldHandle | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { isTyping, onType, onLeave } = useTyping();
  const noticeRef = useRef(0);

  const text = session?.draft?.text ?? "";
  const problem = (!isTyping && session?.draft?.problems?.[0]) || null;
  const message = problem && copy.problem[problem.code](problem.detail);
  // A limit is about the whole text, not about one of its lines.
  const isLocated = problem !== null && problem.end > 0;
  const error =
    message && isLocated
      ? copy.line(lineAt(text, problem.start) + 1, message)
      : message;
  const notices =
    session && !session.draft ? session.document.picture.notices : [];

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
      aria-label={copy.views.tikz}
      className={cn(
        surface.floating,
        "ge-fade-in absolute z-[65] flex flex-col rounded-xl p-2",
        mobile
          ? "inset-x-3 top-[calc(var(--ge-top-chrome-bottom,64px)+8px)] bottom-3"
          : "top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] bottom-4 left-4 w-[var(--ge-dock-width)] pt-[3.25rem] touch:pt-[3.75rem]",
      )}
    >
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
      <div
        data-tikz-status={error ? "error" : "ok"}
        className={cn(
          "flex min-h-14 shrink-0 items-center gap-2 px-1 pt-2",
          !error && notices.length === 0 && "short:hidden",
        )}
      >
        {error ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              wrap
              className="min-w-0 flex-1 justify-start text-left"
              disabled={!isLocated}
              onClick={() =>
                problem && fieldRef.current?.select(placeToFix(problem))
              }
            >
              <CircleAlert
                aria-hidden="true"
                className="size-4 shrink-0 self-start text-[var(--danger)]"
              />
              <span id={errorId}>{error}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              tooltip={copy.discardHint}
              tooltipSide="top"
              onClick={discard}
            >
              {copy.discard}
            </Button>
          </>
        ) : notices.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            wrap
            className="min-w-0 flex-1 justify-start text-left"
            onClick={showNextNotice}
          >
            <Info aria-hidden="true" className="size-4 shrink-0 self-start" />
            {copy.notShown(notices.length)}
          </Button>
        ) : (
          <p className={cn(textStyle.note, "px-2")}>
            {isEmpty ? copy.emptyNote : copy.note}
          </p>
        )}
      </div>
      {/* While typing, a message must not talk over what is being typed. */}
      <p role="status" className="sr-only">
        {isFocused ? null : error}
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

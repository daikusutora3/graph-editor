"use client";

import { useAtom, useAtomValue, useStore } from "jotai";
import { Check, ClipboardCopy, Redo2, Undo2 } from "lucide-react";

import { IconButton, Segment } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { copyTextToClipboard } from "../../adapters/browser/file-actions";
import { useI18n } from "../../i18n/I18nProvider";
import { inputGuidanceCopy } from "../../i18n/input-guidance-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import { editorViewAtom } from "../../shell/state/editor-atoms";
import { tikzIsWaitingAtom, tikzTextAtom } from "../../shell/state/tikz-atoms";
import { useTimedState } from "../hooks/use-timed-state";

type EditorViewBarProps = {
  canRedo: boolean;
  canUndo: boolean;
  mobile: boolean;
  onCopyFailed: (message: string) => void;
  onRedo: () => void;
  onUndo: () => void;
};

/**
 * Switches between drawing and TikZ text. The tabs keep their place when the
 * text opens below them, and get what is needed next to it on their right.
 */
export function EditorViewBar({
  canRedo,
  canUndo,
  mobile,
  onCopyFailed,
  onRedo,
  onUndo,
}: EditorViewBarProps) {
  const { locale, messages } = useI18n();
  const copy = tikzCopy[locale];
  const [view, setView] = useAtom(editorViewAtom);
  const isWaiting = useAtomValue(tikzIsWaitingAtom);
  const isOpen = view === "tikz";

  return (
    <div
      data-editor-view-bar
      data-editor-chrome-control="true"
      className={cn(
        "pointer-events-auto flex items-center rounded-bar p-1",
        mobile
          ? cn("ge-panel min-w-0", isOpen && "grow justify-between")
          : cn(
              "absolute top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] left-4 z-[66]",
              isOpen
                ? "w-[var(--ge-dock-width)] justify-between border border-transparent"
                : "ge-panel",
            ),
      )}
    >
      <div className="grid w-40 min-w-0 shrink grid-cols-1">
        <Segment
          label={copy.viewLabel}
          size="md"
          value={view}
          options={[
            {
              value: "visual",
              label: copy.views.visual,
              tooltip: `${copy.views.visual} (T)`,
            },
            {
              value: "tikz",
              label: copy.views.tikz,
              tooltip: `${copy.views.tikz} (T)`,
              mark: isWaiting && !isOpen ? copy.waiting : undefined,
            },
          ]}
          onChange={setView}
        />
      </div>
      {isOpen ? (
        <div className="flex shrink-0 items-center">
          {mobile ? (
            <>
              <IconButton
                disabled={!canUndo}
                label={messages.toolbar.undo}
                onClick={onUndo}
              >
                <Undo2 className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton
                disabled={!canRedo}
                label={messages.toolbar.redo}
                onClick={onRedo}
              >
                <Redo2 className="size-4" aria-hidden="true" />
              </IconButton>
            </>
          ) : null}
          <CopyTikzButton onFailed={() => onCopyFailed(copy.copyFailure)} />
        </div>
      ) : null}
    </div>
  );
}

function CopyTikzButton({ onFailed }: { onFailed: () => void }) {
  const { locale } = useI18n();
  const store = useStore();
  const [isCopied, setIsCopied] = useTimedState(false, 2000);

  return (
    <>
      <IconButton
        label={tikzCopy[locale].copy}
        size="md"
        tooltipSide="bottom-end"
        onClick={async () => {
          const text = store.get(tikzTextAtom);
          if (text === null) return;
          if (await copyTextToClipboard(text)) setIsCopied(true);
          else onFailed();
        }}
      >
        {isCopied ? (
          <Check
            className="size-4 text-[var(--success-text)]"
            aria-hidden="true"
          />
        ) : (
          <ClipboardCopy className="size-4" aria-hidden="true" />
        )}
      </IconButton>
      <span role="status" className="sr-only">
        {isCopied ? inputGuidanceCopy[locale].copySuccess : null}
      </span>
    </>
  );
}

"use client";

import { useAtomValue, useSetAtom, useStore } from "jotai";
import { Check, ClipboardCopy } from "lucide-react";

import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { copyTextToClipboard } from "../../adapters/browser/file-actions";
import { useI18n } from "../../i18n/I18nProvider";
import { inputGuidanceCopy } from "../../i18n/input-guidance-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import {
  canRedoAtom,
  canUndoAtom,
  redoAtom,
  undoAtom,
} from "../../shell/state/history-atoms";
import { tikzTextAtom } from "../../shell/state/tikz-atoms";
import { PanelHeader } from "../chrome/PanelHeader";
import { StackedHistoryButtons } from "../chrome/ToolbarButtons";
import { useTimedState } from "../hooks/use-timed-state";

export function TikzDockHeader({
  mobile,
  onClose,
  onCopyFailed,
}: {
  mobile: boolean;
  onClose: () => void;
  onCopyFailed: (message: string) => void;
}) {
  const { locale } = useI18n();
  const copy = tikzCopy[locale];

  return (
    <PanelHeader closeKey="T" title={copy.title} onClose={onClose}>
      {mobile ? <HistoryButtons /> : null}
      <CopyButton
        stacked={mobile}
        onFailed={() => onCopyFailed(copy.copyFailure)}
      />
    </PanelHeader>
  );
}

/** For phones, where the text takes the place of the bar with these buttons. */
function HistoryButtons() {
  const canRedo = useAtomValue(canRedoAtom);
  const canUndo = useAtomValue(canUndoAtom);
  const redo = useSetAtom(redoAtom);
  const undo = useSetAtom(undoAtom);
  return (
    <StackedHistoryButtons
      canRedo={canRedo}
      canUndo={canUndo}
      onRedo={redo}
      onUndo={undo}
    />
  );
}

function CopyButton({
  onFailed,
  stacked,
}: {
  onFailed: () => void;
  stacked: boolean;
}) {
  const { locale, messages } = useI18n();
  const store = useStore();
  const [isCopied, setIsCopied] = useTimedState(false, 2000);
  const Icon = isCopied ? Check : ClipboardCopy;

  return (
    <>
      <Button
        aria-label={tikzCopy[locale].copy}
        layout={stacked ? "stacked" : "inline"}
        onClick={async () => {
          const text = store.get(tikzTextAtom);
          if (text === null) return;
          if (await copyTextToClipboard(text)) setIsCopied(true);
          else onFailed();
        }}
      >
        <Icon
          className={cn(
            stacked ? "size-icon-lg" : "size-4",
            isCopied && "text-[var(--success-text)]",
          )}
          aria-hidden="true"
        />
        {messages.common.copy}
      </Button>
      <span role="status" className="sr-only">
        {isCopied ? inputGuidanceCopy[locale].copySuccess : null}
      </span>
    </>
  );
}

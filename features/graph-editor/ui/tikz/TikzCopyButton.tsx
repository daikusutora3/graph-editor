"use client";

import { useStore } from "jotai";
import { Check, ClipboardCopy } from "lucide-react";

import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { copyTextToClipboard } from "../../adapters/browser/file-actions";
import { useI18n } from "../../i18n/I18nProvider";
import { inputGuidanceCopy } from "../../i18n/input-guidance-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import { tikzTextAtom } from "../../shell/state/tikz-atoms";
import { useTimedState } from "../hooks/use-timed-state";

export function TikzCopyButton({
  onFailed,
  stacked,
}: {
  onFailed: (message: string) => void;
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
          else onFailed(tikzCopy[locale].copyFailure);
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

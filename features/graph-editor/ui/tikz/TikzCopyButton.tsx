"use client";

import { useStore } from "jotai";
import { Check, ClipboardCopy } from "lucide-react";

import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { copyTextToClipboard } from "../../adapters/browser/file-actions";
import { useI18n } from "../../i18n/I18nProvider";
import { inputGuidanceCopy } from "../../i18n/input-guidance-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import { tikzCurrentTextAtom } from "../../shell/state/tikz-atoms";
import { useTimedState } from "../hooks/use-timed-state";

export function TikzCopyButton({
  text,
  figure,
  draft,
  onFailed,
  mobile,
}: {
  text: string | null;
  figure: string | undefined;
  draft: boolean;
  onFailed: (message: string) => void;
  mobile: boolean;
}) {
  const { locale, messages } = useI18n();
  const store = useStore();
  const [copiedText, setCopiedText] = useTimedState<string | null>(null, 2000);
  const isCopied = Boolean(text) && copiedText === text;
  const label = draft ? tikzCopy[locale].copyDraft : tikzCopy[locale].copy;
  const Icon = isCopied ? Check : ClipboardCopy;

  return (
    <>
      <Button
        aria-label={label}
        tooltip={label}
        disabled={!text}
        size={mobile ? "lg" : "md"}
        variant={mobile ? (isCopied ? "success" : "primary") : "ghost"}
        wrap={mobile}
        onClick={async () => {
          if (!text || store.get(tikzCurrentTextAtom) !== text) return;
          const copied = await copyTextToClipboard(
            draft ? text : (figure ?? text),
          );
          if (store.get(tikzCurrentTextAtom) !== text) return;
          setCopiedText(copied ? text : null);
          if (!copied) onFailed(tikzCopy[locale].copyFailure);
        }}
      >
        <Icon
          className={cn(
            "size-4 shrink-0",
            isCopied && "text-[var(--success-text)]",
          )}
          aria-hidden="true"
        />
        {mobile && isCopied ? messages.common.copied : label}
      </Button>
      <span role="status" className="sr-only">
        {isCopied ? inputGuidanceCopy[locale].copySuccess : null}
      </span>
    </>
  );
}

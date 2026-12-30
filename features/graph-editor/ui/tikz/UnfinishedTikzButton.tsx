"use client";

import { useAtomValue } from "jotai";
import { CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import { preloadTikzDock } from "./DeferredTikzDock";
import { tikzIsWaitingAtom } from "../../shell/state/tikz-atoms";

/**
 * Leads back to TikZ text that the drawing cannot follow yet. Few people write
 * TikZ, so nothing of it shows on the canvas otherwise.
 */
export function UnfinishedTikzButton({
  mobile,
  onOpen,
}: {
  mobile: boolean;
  onOpen: () => void;
}) {
  const { locale } = useI18n();
  const copy = tikzCopy[locale];
  const isWaiting = useAtomValue(tikzIsWaitingAtom);
  if (!isWaiting) return null;

  return (
    <Button
      data-unfinished-tikz
      data-editor-chrome-control="true"
      variant="secondary"
      className={cn(
        "ge-panel pointer-events-auto absolute top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] z-[66] min-h-11 rounded-xl px-3.5",
        mobile ? "left-3" : "left-4",
      )}
      tooltip={copy.unfinishedHint}
      tooltipSide="bottom-start"
      onFocus={preloadTikzDock}
      onPointerEnter={preloadTikzDock}
      onClick={onOpen}
    >
      <CircleAlert className="size-4 text-[var(--danger)]" aria-hidden="true" />
      {copy.unfinished}
    </Button>
  );
}

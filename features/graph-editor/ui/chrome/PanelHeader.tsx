"use client";

import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";

import { IconButton } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";

/** The row above a panel: its name, actions on the whole of it, and ×. */
export function PanelHeader({
  back,
  children,
  closeKey,
  meta,
  onClose,
  title,
}: {
  /** Shows a back arrow before the title for panels reached from another panel. */
  back?: { label: string; onClick: () => void };
  children?: ReactNode;
  /** The key that closes the panel too, for the tooltip. */
  closeKey: string;
  meta?: string;
  onClose: () => void;
  title: string;
}) {
  const { messages } = useI18n();

  return (
    <div
      className={cn(
        "flex h-12 shrink-0 items-center justify-between border-b border-[var(--hair)] pr-2",
        back ? "pl-2" : "pl-4",
      )}
    >
      {back ? (
        <IconButton
          label={back.label}
          size="md"
          tooltipSide="bottom-start"
          className="mr-1 text-[var(--muted)] hover:text-[var(--text)]"
          onClick={back.onClick}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </IconButton>
      ) : null}
      <span className="mr-auto flex min-w-0 items-baseline gap-2.5">
        <h2 className="truncate text-sm font-semibold text-[var(--text)]">
          {title}
        </h2>
        {meta ? (
          <span
            className={cn(
              "font-mono text-meta font-medium text-[var(--muted)]",
              children && "@max-[359px]/editor:hidden",
            )}
          >
            {meta}
          </span>
        ) : null}
      </span>
      {children}
      <IconButton
        data-panel-close="true"
        label={messages.common.close}
        size="md"
        tooltip={`${messages.common.close} (${closeKey})`}
        tooltipSide="bottom-end"
        className="text-[var(--muted)] hover:text-[var(--text)]"
        onClick={onClose}
      >
        <X className="size-4" />
      </IconButton>
    </div>
  );
}

"use client";

import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { focusRing, pressFeedback } from "@/components/ui/controls";
import { BrandLogo } from "@/components/brand/BrandLogo";
import {
  EmptyStateIllustration,
  type StartMethod,
} from "./EmptyStateIllustration";

import { EmptyStateFooter } from "./EmptyStateFooter";
import { preloadFilePanels } from "./DeferredFilePanels";
import { surface } from "@/components/ui/surfaces";

export function EmptyState({
  mobile,
  onDraw,
  onOpenPaste,
  onOpenSamples,
}: {
  mobile: boolean;
  onDraw: () => void;
  onOpenPaste: () => void;
  onOpenSamples: () => void;
}) {
  const { messages } = useI18n();
  const cards = messages.chrome.emptyCards;

  return (
    <div
      data-editor-empty-state
      className={
        mobile
          ? "pointer-events-none absolute inset-0 z-50 grid place-items-center px-4 pt-[calc(var(--ge-top-chrome-bottom,64px)+var(--ge-unfinished-tikz-height)+8px)] pb-[calc(var(--ge-mobile-controls-bottom,92px)+8px)]"
          : "pointer-events-none absolute inset-0 z-50 grid place-items-center px-5 pt-[calc(var(--ge-top-chrome-bottom,68px)+var(--ge-unfinished-tikz-height)+12px)] pb-[7.5rem] short:pb-[5.25rem]"
      }
    >
      <div className="pointer-events-auto flex max-h-full min-h-0 w-full max-w-[640px] flex-col items-center gap-3 sm:gap-4">
        <div className="flex min-h-0 w-full flex-col items-center gap-3 overflow-y-auto overscroll-contain p-1 sm:gap-5 short:gap-1">
          <div
            className={cn(
              "flex shrink-0 items-center gap-2 short:hidden",
              // The cards matter more where a small phone cannot show both.
              mobile && "[@media(max-height:600px)]:hidden",
            )}
          >
            <BrandLogo size={32} />
            <span
              translate="no"
              className="text-xl font-semibold tracking-tight text-[var(--text)]"
            >
              {messages.app.title}
            </span>
          </div>

          <div className="grid w-full shrink-0 gap-3 sm:grid-cols-3">
            <EmptyCard
              body={cards.paste.body}
              method="paste"
              title={cards.paste.title}
              onClick={onOpenPaste}
            />
            <EmptyCard
              body={cards.sample.body}
              method="sample"
              title={cards.sample.title}
              onClick={onOpenSamples}
            />
            <EmptyCard
              body={cards.draw.body}
              method="draw"
              title={cards.draw.title}
              onClick={onDraw}
            />
          </div>

          <EmptyStateFooter mobile={mobile} />
        </div>
      </div>
    </div>
  );
}

function EmptyCard({
  body,
  method,
  title,
  onClick,
}: {
  body: string;
  method: StartMethod;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onPointerEnter={method === "paste" ? preloadFilePanels : undefined}
      onFocus={method === "paste" ? preloadFilePanels : undefined}
      onClick={onClick}
      className={cn(
        surface.card,
        "group flex min-w-0 items-stretch overflow-hidden text-left transition-colors duration-150 hover:border-[var(--accent)] focus-visible:border-[var(--accent)] sm:flex-col",
        focusRing,
        pressFeedback,
      )}
    >
      <span className="pointer-events-none flex min-h-24 w-24 shrink-0 items-center justify-center py-2.5 pl-2.5 text-[var(--text-2)] sm:h-32 sm:w-full sm:px-4 sm:pt-4 sm:pb-0 @max-[399px]/editor:min-h-[72px] @max-[399px]/editor:w-[72px] short:min-h-0 short:py-2 short:sm:h-16">
        <EmptyStateIllustration method={method} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-3 py-4 sm:justify-start sm:px-4 @max-[399px]/editor:px-2 short:gap-1 short:py-2.5">
        <span className="flex items-center justify-between gap-2 text-control font-semibold text-[var(--text)] sm:text-sm">
          <span>{title}</span>
          <ArrowRight
            aria-hidden="true"
            className="size-3.5 shrink-0 text-[var(--muted)] transition-colors group-hover:text-[var(--accent)] @max-[399px]/editor:hidden"
          />
        </span>
        <span className="text-xs leading-relaxed text-[var(--muted)]">
          {body}
        </span>
      </span>
    </button>
  );
}

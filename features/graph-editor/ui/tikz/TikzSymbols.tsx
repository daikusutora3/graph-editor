"use client";

import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/utils";
import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import type { TikzSymbol } from "../../adapters/browser/text-field";

const symbols: TikzSymbol[] = ["\\", "{}", "()", "[]", ";", "--"];

/** Preserve the native text selection and the software keyboard between taps. */
export function TikzSymbols({
  onInsert,
  onDone,
}: {
  onInsert: (symbol: TikzSymbol) => void;
  onDone: () => void;
}) {
  const { locale } = useI18n();
  const copy = tikzCopy[locale];
  return (
    <div
      role="group"
      aria-label={copy.symbols}
      className="flex shrink-0 items-center justify-between gap-0.5 border-t border-[var(--hair)] p-1"
      onPointerDown={(event) => event.preventDefault()}
    >
      {symbols.map((symbol) => (
        <Button
          key={symbol}
          variant="secondary"
          className={cn(
            "min-w-11 flex-1 px-0 font-mono text-base touch:px-0",
            symbol === "--" && "@max-[359px]/editor:hidden",
          )}
          onClick={() => onInsert(symbol)}
        >
          {symbol}
        </Button>
      ))}
      <Button active className="touch:px-2" onClick={onDone}>
        {copy.done}
      </Button>
    </div>
  );
}

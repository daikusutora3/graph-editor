"use client";

import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  controlIcon,
  focusRing,
  pressFeedback,
  rowBleed,
} from "./control-styles";

export function OptionToggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        rowBleed,
        "flex min-h-11 items-center gap-3 rounded-lg text-left text-control font-medium text-[var(--text-2)] transition-colors enabled:hover:bg-[var(--fill)]",
        focusRing,
        pressFeedback,
        controlIcon,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "order-last ml-auto grid size-icon-lg shrink-0 place-items-center rounded-md border transition-colors",
          checked
            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
            : "border-[var(--control-border)] bg-[var(--panel-solid)]",
        )}
      >
        {checked ? <Check className="size-3" strokeWidth={1.75} /> : null}
      </span>
      <span className="min-w-0 whitespace-normal">{label}</span>
    </button>
  );
}

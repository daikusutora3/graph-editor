"use client";

import { cn } from "@/lib/utils";

import { focusRing, pressFeedback, rowBleed } from "./control-styles";

/** An on/off setting that applies at once. The whole row is the control. */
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
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "order-last ml-auto flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5 transition-colors motion-reduce:transition-none",
          checked
            ? "border-[var(--accent)] bg-[var(--accent)]"
            : "border-[var(--control-border)] bg-[var(--panel-solid)]",
        )}
      >
        <span
          className={cn(
            "size-3.5 rounded-full transition-[translate,background-color] motion-reduce:transition-none",
            checked ? "translate-x-4 bg-white" : "bg-[var(--control-border)]",
          )}
        />
      </span>
      <span className="min-w-0 whitespace-normal">{label}</span>
    </button>
  );
}

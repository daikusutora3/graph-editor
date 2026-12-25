"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden="true"
      className="grid h-[22px] min-w-6 place-items-center rounded-md bg-[var(--fill)] px-1.5 font-mono text-xs font-semibold text-[var(--muted)] touch:hidden"
    >
      {children}
    </kbd>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-meta font-medium [overflow-wrap:anywhere] text-[var(--muted)]">
        {children}
      </span>
    </span>
  );
}

export function Hairline({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("h-px w-full bg-[var(--hair)]", className)}
    />
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "rounded-lg px-3 py-2 text-xs leading-relaxed font-semibold text-pretty",
        "bg-[var(--warning)] text-[var(--warning-text)]",
      )}
    >
      {children}
    </div>
  );
}

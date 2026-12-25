"use client";

import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { controlIcon, focusRing } from "./control-styles";

/** Rarely used settings behind one line. Open it from the start when one is in use. */
export function Disclosure({
  children,
  defaultOpen = false,
  label,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  label: string;
}) {
  // The browser toggles <details>; a changing `open` prop would fight it.
  const [initiallyOpen] = useState(defaultOpen);

  return (
    <details className="group/disclosure shrink-0" open={initiallyOpen}>
      <summary
        className={cn(
          "flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 rounded-md pr-1.5 text-control font-medium text-[var(--muted)] transition-colors hover:text-[var(--text)] touch:min-h-11 [&::-webkit-details-marker]:hidden",
          focusRing,
          controlIcon,
        )}
      >
        <ChevronRight
          className="size-3.5 transition-transform group-open/disclosure:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        {label}
      </summary>
      <div className="flex flex-col gap-3 pt-2">{children}</div>
    </details>
  );
}

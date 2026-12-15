"use client";

import { Check, ChevronDown, Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { reading } from "./reading";
import type { AppLocale } from "@/lib/site-metadata";
import { cn } from "@/lib/utils";
import { menuStyle } from "@/components/ui/surfaces";

export function ContentLanguageMenu({
  label,
  current,
  options,
  preserveGuideSection = false,
}: {
  preserveGuideSection?: boolean;
  label: string;
  current: AppLocale;
  options: readonly { locale: AppLocale; name: string; href: string }[];
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [fragment, setFragment] = useState("");
  useEffect(() => {
    if (!preserveGuideSection) return;
    const update = () => {
      const hash = window.location.hash;
      const target = document.getElementById(hash.slice(1));
      setFragment(
        target?.closest("#guide-content") || target?.id === "guide-top"
          ? hash
          : "",
      );
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [preserveGuideSection]);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !menu.contains(event.target))
        menu.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !menu.open) return;
      menu.open = false;
      menu.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const currentName = options.find((option) => option.locale === current)?.name;
  return (
    <nav aria-label={label} className="shrink-0">
      <details ref={ref} className="group relative">
        <summary
          className={cn(
            reading.action,
            "min-w-11 cursor-pointer list-none justify-center gap-1.5 text-xs max-sm:px-1 [&::-webkit-details-marker]:hidden",
          )}
          aria-label={`${label}: ${currentName}`}
        >
          <Languages className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{currentName}</span>
          <ChevronDown
            className="size-3 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none max-[320px]:hidden"
            aria-hidden="true"
          />
        </summary>
        <div
          className={cn(
            menuStyle.surface,
            "ge-pop absolute top-full right-0 z-30 mt-1 flex w-44 flex-col gap-0.5",
          )}
        >
          {options.map((option) => (
            <a
              key={option.locale}
              href={`${option.href}${fragment}`}
              hrefLang={option.locale}
              lang={option.locale}
              aria-current={option.locale === current ? "page" : undefined}
              className={cn(
                reading.action,
                "w-full justify-between text-sm aria-[current=page]:bg-[var(--segment-track)] aria-[current=page]:font-semibold",
              )}
            >
              {option.name}
              {option.locale === current ? (
                <Check
                  className="size-4 text-[var(--segment-icon)]"
                  aria-hidden="true"
                />
              ) : null}
            </a>
          ))}
        </div>
      </details>
    </nav>
  );
}

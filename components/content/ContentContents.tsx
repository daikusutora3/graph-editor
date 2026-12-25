"use client";

import { ChevronDown, List } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { focusRing } from "@/components/ui/control-styles";
import { cn } from "@/lib/utils";
import { reading } from "./reading";
import { observeReadingPosition } from "./reading-position";
import { tieSpaces } from "./tie-spaces";
import styles from "./ReadingLayout.module.css";

type ContentsLink = { href: string; title: string };
export type ContentsEntry = ContentsLink & {
  children?: readonly ContentsLink[];
};

/** Start at the first section, then follow the headings as they pass the header. */
function useActiveEntry(entries: readonly ContentsEntry[]) {
  const [active, setActive] = useState<string>();
  useEffect(() => {
    const links = entries.flatMap((entry) => [
      entry,
      ...(entry.children ?? []),
    ]);
    return observeReadingPosition(links, setActive);
  }, [entries]);
  return active;
}

/**
 * Table of contents. On wide screens it sits beside the text and marks the
 * section being read; on narrow screens it folds into one row that opens the
 * list.
 */
export function ContentContents({
  title,
  entries,
}: {
  title: string;
  entries: readonly ContentsEntry[];
}) {
  const [open, setOpen] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const sectionInView = useActiveEntry(entries);
  const active = sectionInView ?? entries.at(0)?.href;
  const listId = useId();
  const list = useRef<HTMLOListElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const activeEntry = entries.find(
    (entry) =>
      entry.href === active ||
      entry.children?.some((child) => child.href === active),
  );
  useLayoutEffect(() => {
    const button = toggle.current;
    const menu = list.current;
    const nav = button?.parentElement;
    if (!open || !nav || !button || !menu) return;
    const measure = () => {
      if (!button.getClientRects().length) {
        setOpen(false);
        return;
      }
      const bottom = button.getBoundingClientRect().bottom;
      menu.style.setProperty("--contents-top", Math.ceil(bottom) + "px");
    };
    if (window.innerHeight - button.getBoundingClientRect().bottom < 160) {
      button.scrollIntoView({ block: "start", behavior: "instant" });
    }
    measure();
    const outside = (event: Event) => {
      if (event.target instanceof Node && !nav.contains(event.target))
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      setOpen(false);
      button.focus({ preventScroll: true });
    };
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      menu.style.removeProperty("--contents-top");
    };
  }, [open]);

  // Keep the active row in view without scrolling the document itself.
  useLayoutEffect(() => {
    const menu = list.current;
    const row = menu?.querySelector('[aria-current="location"]');
    if (!menu || !row || menu.scrollHeight <= menu.clientHeight) return;
    const bounds = menu.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < bounds.top) menu.scrollTop += top - bounds.top;
    else if (bottom > bounds.bottom) menu.scrollTop += bottom - bounds.bottom;
  }, [active, open]);

  const renderLink = (
    { href, title: label }: ContentsLink,
    current = href === active,
  ) => (
    <a
      href={href}
      aria-current={current ? "location" : undefined}
      onClick={() => {
        setOpen(false);
        setOverrides({});
      }}
      className={reading.contentsLink}
    >
      {tieSpaces(label)}
    </a>
  );
  const heading = (
    <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
      <List className="size-4" aria-hidden="true" />
      {title}
    </span>
  );
  return (
    <aside
      className={cn(
        "mb-5 min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mb-0",
        styles.contents,
      )}
    >
      <nav aria-label={title}>
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            focusRing,
            "ge-focus-inset flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-[var(--text)] hover:bg-[var(--fill)] lg:hidden",
          )}
        >
          {heading}
          <span className="flex-1 truncate text-left text-sm text-[var(--muted)]">
            {sectionInView && (
              <span className="border-l border-[var(--line)] pl-3">
                {activeEntry?.title}
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-[var(--muted)] transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
        <p className="mb-2 hidden py-1 pl-2 lg:block">{heading}</p>
        <ol
          ref={list}
          id={listId}
          className={cn(
            "ge-scrollbar lg:block",
            open ? "block" : "hidden",
            styles.contentsList,
          )}
        >
          {entries.map((entry) => {
            if (!entry.children?.length)
              return <li key={entry.href}>{renderLink(entry)}</li>;
            const inSection =
              entry.href === active ||
              entry.children.some((child) => child.href === active);
            const expanded = overrides[entry.href] ?? inSection;
            const groupId = `${listId}-${entry.href.slice(1)}`;
            return (
              <li key={entry.href} className={styles.branch}>
                {renderLink(
                  entry,
                  entry.href === active || (inSection && !expanded),
                )}
                <button
                  type="button"
                  aria-label={entry.title}
                  aria-expanded={expanded}
                  aria-controls={groupId}
                  onClick={() =>
                    setOverrides((previous) => ({
                      ...previous,
                      [entry.href]: !expanded,
                    }))
                  }
                  className={cn(
                    focusRing,
                    "ge-focus-inset absolute top-0 right-0 grid size-11 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--fill)] hover:text-[var(--text)] lg:size-10",
                  )}
                >
                  <ChevronDown
                    aria-hidden="true"
                    className={cn("size-4", !expanded && "-rotate-90")}
                  />
                </button>
                <ol id={groupId} hidden={!expanded}>
                  {entry.children.map((child) => (
                    <li key={child.href}>{renderLink(child)}</li>
                  ))}
                </ol>
              </li>
            );
          })}
        </ol>
      </nav>
    </aside>
  );
}

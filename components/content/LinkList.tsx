import Link from "next/link";
import type { ReactNode } from "react";
import { focusRing } from "@/components/ui/control-styles";
import { cn } from "@/lib/utils";
import { reading } from "./reading";

export type LinkListItem = {
  href: string;
  title: string;
  description?: string;
  /** A short line above the title (an article's category). */
  meta?: string;
  /** A small picture beside the text. */
  figure?: ReactNode;
};

/**
 * A list of pages or sections, one row each, separated by hairlines. Used for
 * the article index and related articles.
 */
export function LinkList({
  items,
  headingLevel,
  className,
}: {
  items: readonly LinkListItem[];
  /** Render titles as headings when the list is the page's main content. */
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const Title = headingLevel ? (`h${headingLevel}` as const) : "span";
  return (
    <ul className={cn(reading.rows, className)}>
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            prefetch={false}
            className={cn(
              focusRing,
              "group flex min-h-12 flex-col gap-3 rounded-md py-4 min-[520px]:flex-row min-[520px]:items-center min-[520px]:gap-5",
            )}
          >
            {item.figure ? (
              <span className="w-full shrink-0 rounded-lg bg-[var(--fill)] px-4 py-2 text-[var(--text-2)] min-[520px]:w-40 min-[520px]:px-2 md:w-60 [&>svg]:mx-auto [&>svg]:max-w-64">
                {item.figure}
              </span>
            ) : null}
            <span className="min-w-0">
              {item.meta ? (
                <span className="mb-1 block text-xs leading-5 font-medium text-[var(--muted)]">
                  {item.meta}
                </span>
              ) : null}
              <Title className="block text-base leading-7 font-semibold text-balance text-[var(--text)] underline-offset-4 group-hover:underline md:text-lg">
                {item.title}
              </Title>
              {item.description ? (
                <span className={cn("mt-1 block text-pretty", reading.caption)}>
                  {item.description}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

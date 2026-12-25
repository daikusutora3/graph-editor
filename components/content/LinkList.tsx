import Link from "next/link";
import type { ReactNode } from "react";
import { focusRing } from "@/components/ui/control-styles";
import { cn } from "@/lib/utils";
import { reading } from "./reading";
import { tieSpaces } from "./tie-spaces";

export type LinkListItem = {
  href: string;
  title: string;
  description?: string;
  /** A short line above the title (an article's category). */
  meta?: string;
  /** A picture above or beside the text. */
  figure?: ReactNode;
};

/**
 * Links to pages, each with its picture. The article index sets them side by
 * side with the picture on top; related articles take one row each, with the
 * picture beside the text. Both stack on a phone.
 */
export function LinkList({
  items,
  headingLevel,
  layout = "rows",
  className,
}: {
  items: readonly LinkListItem[];
  /** Render titles as headings when the list is the page's main content. */
  headingLevel?: 2 | 3;
  layout?: "rows" | "columns";
  className?: string;
}) {
  const Title = headingLevel ? (`h${headingLevel}` as const) : "span";
  const columns = layout === "columns";
  return (
    <ul
      className={cn(
        columns
          ? "grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:gap-x-12"
          : "space-y-6",
        className,
      )}
    >
      {items.map((item) => (
        <li key={item.href} className="min-w-0">
          <Link
            href={item.href}
            prefetch={false}
            className={cn(
              focusRing,
              "group flex min-h-12 flex-col gap-4 rounded-xl",
              !columns &&
                "min-[520px]:flex-row min-[520px]:items-center min-[520px]:gap-6",
            )}
          >
            {item.figure ? (
              <span
                className={cn(
                  reading.drawing,
                  "block w-full shrink-0 overflow-hidden transition-colors group-hover:border-[var(--accent)]",
                  !columns && "min-[520px]:w-56",
                )}
              >
                {item.figure}
              </span>
            ) : null}
            <span className="min-w-0">
              {item.meta ? (
                <span className="mb-1 block text-xs leading-5 font-medium text-[var(--muted)]">
                  {item.meta}
                </span>
              ) : null}
              <Title
                className={cn(
                  "block font-semibold text-balance text-[var(--text)] underline-offset-4 group-hover:underline",
                  columns
                    ? "text-lg leading-7 lg:text-xl lg:leading-8"
                    : "text-base leading-7 sm:text-lg",
                )}
              >
                {tieSpaces(item.title)}
              </Title>
              {item.description ? (
                <span
                  className={cn(
                    "block text-pretty",
                    reading.caption,
                    columns ? "mt-2" : "mt-1",
                  )}
                >
                  {tieSpaces(item.description)}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

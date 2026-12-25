import type { ReactNode } from "react";
import { contentNavigationCopy } from "@/lib/content-navigation";
import type { AppLocale } from "@/lib/site-metadata";
import { ContentContents, type ContentsEntry } from "./ContentContents";
import { ContentHeader } from "./ContentNavigation";
import readingStyles from "./ReadingLayout.module.css";
import { focusRing } from "@/components/ui/control-styles";
import { reading } from "./reading";
import { tieSpaces } from "./tie-spaces";
import { cn } from "@/lib/utils";

/** The same outer edges as the header. */
export function ReadingContainer({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-[var(--reading-gutter)] pt-8 pb-12 sm:pt-12 sm:pb-16">
      {children}
    </div>
  );
}

export function ReadingIntro({
  title,
  description,
  before,
  children,
}: {
  title: string;
  description?: string;
  /** A short line above the title (breadcrumb). */
  before?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-4 max-w-[var(--reading-column)] sm:mb-6 lg:mb-10">
      {before}
      <h1 className={reading.title}>{tieSpaces(title)}</h1>
      {description ? (
        <p className={cn("mt-4", reading.lead)}>{tieSpaces(description)}</p>
      ) : null}
      {children}
    </header>
  );
}

/**
 * The title, the contents and the text. On wide screens the contents sit to the
 * left of one column that holds the title and the text, so both start at the
 * same edge.
 */
export function ReadingBody({
  id,
  locale,
  entries,
  intro,
  children,
}: {
  id: string;
  locale: AppLocale;
  entries: readonly ContentsEntry[];
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 lg:grid lg:grid-cols-[13rem_minmax(0,var(--reading-column))] lg:grid-rows-[auto_1fr] lg:gap-x-12 xl:gap-x-20">
      <div className="mx-auto w-full max-w-[var(--reading-column)] min-w-0 lg:col-start-2">
        {intro}
      </div>
      <ContentContents
        title={contentNavigationCopy[locale].contents}
        entries={entries}
      />
      <article
        id={id}
        tabIndex={-1}
        className="@container/reading mx-auto w-full max-w-[var(--reading-column)] min-w-0 lg:col-start-2"
      >
        {children}
      </article>
    </div>
  );
}

export function ReadingPage({
  locale,
  section,
  slug,
  topId,
  contentId,
  skipLabel,
  structuredData,
  children,
}: {
  locale: AppLocale;
  section: "guide" | "articles";
  slug?: string;
  topId: string;
  contentId: string;
  skipLabel: string;
  structuredData: Record<string, unknown> | readonly Record<string, unknown>[];
  children: ReactNode;
}) {
  return (
    <main
      id={topId}
      data-reading
      className={cn(
        "min-h-dvh bg-[var(--panel-solid)] [overflow-wrap:anywhere] text-[var(--text)]",
        readingStyles.page,
      )}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <a
        href={`#${contentId}`}
        className={cn(
          "sr-only fixed top-3 left-3 z-50 rounded-lg bg-[var(--panel-solid)] px-4 py-3 text-sm focus:not-sr-only",
          focusRing,
        )}
      >
        {skipLabel}
      </a>
      <ContentHeader locale={locale} section={section} slug={slug} />
      {children}
    </main>
  );
}

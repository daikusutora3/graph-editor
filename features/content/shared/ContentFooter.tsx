import { ArrowUp, ExternalLink } from "lucide-react";
import { reading } from "./reading";
import { readingCopy } from "./reading-copy";
import type { Locale } from "@/lib/locale";
import { APP_NAME, AUTHOR_NAME, REPOSITORY_URL } from "@/lib/site-metadata";

/** One quiet line: the site and author on the left, two links on the right. */
export function ContentFooter({
  locale,
  topId,
}: {
  locale: Locale;
  topId: string;
}) {
  const copy = readingCopy[locale];
  return (
    <footer className="mt-12 flex flex-wrap items-center justify-between gap-x-6 border-t border-[var(--hair)] pt-3 sm:mt-16">
      <p className="py-2 text-sm text-[var(--muted)]" translate="no">
        <span className="font-medium text-[var(--text-2)]">{APP_NAME}</span> by{" "}
        {AUTHOR_NAME}
      </p>
      <div className="flex flex-wrap items-center gap-x-5">
        <a href={`#${topId}`} className={reading.quietLink}>
          <ArrowUp className="size-3.5 shrink-0" aria-hidden="true" />
          {copy.backToTop}
        </a>
        <a
          href={REPOSITORY_URL}
          rel="noreferrer"
          aria-label={copy.githubLink}
          className={reading.quietLink}
        >
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          GitHub
        </a>
      </div>
    </footer>
  );
}

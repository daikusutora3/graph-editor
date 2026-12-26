import type { AppLocale } from "@/lib/site-metadata";
import { readingCopy } from "./reading-copy";
import { cn } from "@/lib/utils";
import { ContentCopyButton } from "./ContentCopyButton";
import { reading } from "./reading";
import { tieSpaces } from "./tie-spaces";

export type CodeSample = { title: string; code: string; note?: string };

/** Inputs or code snippets. The title or note and the copy button head the frame. */
export function CodeSamples({
  samples,
  hideTitle = false,
  locale,
  className,
}: {
  hideTitle?: boolean;
  samples: readonly CodeSample[];
  locale: AppLocale;
  className?: string;
}) {
  const {
    copySample,
    example: { copySuccess, copyFailure },
  } = readingCopy[locale];
  const labels = { copy: copySample, copySuccess, copyFailure };
  return (
    <div className={cn("space-y-5", className)}>
      {samples.map((sample) => (
        <div key={sample.title} className={reading.frame}>
          <div className="flex items-start gap-x-3 border-b border-[var(--line)] pr-1 pl-4">
            <div className="min-w-0 flex-1 py-2.5">
              {hideTitle ? null : (
                <h3 className="text-sm leading-6 font-semibold text-[var(--text)]">
                  {sample.title}
                </h3>
              )}
              {sample.note ? (
                <p className={reading.caption}>{tieSpaces(sample.note)}</p>
              ) : null}
            </div>
            <ContentCopyButton
              text={sample.code}
              title={sample.title}
              labels={labels}
            />
          </div>
          <pre className={reading.code} translate="no">
            <code>{sample.code}</code>
          </pre>
        </div>
      ))}
    </div>
  );
}

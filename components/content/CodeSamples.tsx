import { cn } from "@/lib/utils";
import { ContentCopyButton } from "./ContentCopyButton";
import { reading } from "./reading";

export type CodeSample = { title: string; code: string; note?: string };

/** Inputs or code snippets, each with a title, an optional note, and a copy button. */
export function CodeSamples({
  samples,
  hideTitle = false,
  labels,
  className,
}: {
  hideTitle?: boolean;
  samples: readonly CodeSample[];
  labels: { copy: string; copySuccess: string; copyFailure: string };
  className?: string;
}) {
  return (
    <div className={cn("space-y-5", className)}>
      {samples.map((sample) => (
        <div key={sample.title} className="min-w-0">
          <div className="flex flex-wrap items-center justify-end gap-x-3">
            {!hideTitle && (
              <h3 className="mr-auto text-sm leading-6 font-semibold text-[var(--text)]">
                {sample.title}
              </h3>
            )}
            <ContentCopyButton
              text={sample.code}
              title={sample.title}
              labels={labels}
            />
          </div>
          {sample.note ? (
            <p className={reading.caption}>{sample.note}</p>
          ) : null}
          <pre className={cn("mt-2", reading.code)} translate="no">
            <code>{sample.code}</code>
          </pre>
        </div>
      ))}
    </div>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { reading } from "./reading";
import { tieSpaces } from "./tie-spaces";

/** Longer code still has to wrap in the narrowest text column. */
const MAX_UNBROKEN_CODE = 24;
/** Setting names that would otherwise break after the hyphen. */
const UNBROKEN_NAME = /([01]-indexed)/;

/** Splits text and gives each part a stable key: its place in the text. */
function splitText(text: string, separator: string | RegExp) {
  let offset = 0;
  return text.split(separator).map((part) => {
    const key = offset;
    offset += part.length + 1;
    return { key, part };
  });
}

function PlainText({ text }: { text: string }) {
  return splitText(tieSpaces(text), UNBROKEN_NAME).map(
    ({ key, part }, position) =>
      position % 2 === 1 ? (
        <span key={key} className="whitespace-nowrap">
          {part}
        </span>
      ) : (
        part
      ),
  );
}

/**
 * Running text where `backticks` mark code, as written in the content files.
 * Short code and the names "0-indexed" and "1-indexed" stay on one line.
 */
export function InlineText({ text }: { text: string }) {
  return splitText(text, "`").map(({ key, part }, position) =>
    position % 2 === 1 ? (
      <code
        key={key}
        className={cn(
          reading.inlineCode,
          part.length <= MAX_UNBROKEN_CODE && "whitespace-nowrap",
        )}
        translate="no"
      >
        {part}
      </code>
    ) : (
      <PlainText key={key} text={part} />
    ),
  );
}

/**
 * A titled section of a reading page. `id` makes it a contents target; the
 * page-level stylesheet keeps targets clear of the sticky header.
 */
export function ContentSection({
  id,
  headingId = id ? `${id}-title` : undefined,
  anchorId,
  title,
  action,
  description,
  children,
  headingLevel = 2,
  className,
}: {
  id?: string;
  headingId?: string;
  /** An extra anchor kept for old links to this section. */
  anchorId?: string;
  title: string;
  /** A short link beside the heading ("All articles →"). */
  action?: ReactNode;
  description?: string;
  children: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-labelledby={headingId}
      className={cn("min-w-0 outline-none", className)}
    >
      {anchorId ? (
        <span id={anchorId} className="block" aria-hidden="true" />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Heading
          id={headingId}
          tabIndex={headingId ? -1 : undefined}
          className={cn(
            "outline-none",
            headingLevel === 3 ? reading.subheading : reading.heading,
          )}
        >
          {tieSpaces(title)}
        </Heading>
        {action}
      </div>
      {description ? (
        <p className={cn("mt-3", reading.body)}>{tieSpaces(description)}</p>
      ) : null}
      {children}
    </section>
  );
}

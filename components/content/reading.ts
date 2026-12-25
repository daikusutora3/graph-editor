/**
 * Recipes for the reading pages (guide and articles).
 *
 * The reading pages are plain documents with a single background, hairline-separated
 * lists, and figures only where they explain something. Pick a recipe by the
 * role of the element. Do not hand-roll type, link, or list styles in page code;
 * add a recipe here (and to docs/design-system.md) instead.
 */
import { cn } from "@/lib/utils";
import { focusRing } from "@/components/ui/control-styles";

/** Where you are, in the header and in the contents. */
const current =
  "aria-[current]:bg-[var(--accent-fill)] aria-[current]:font-semibold aria-[current]:text-[var(--accent-text)]";

export const reading = {
  /** Page title (one `h1` per page). */
  title:
    "max-w-3xl text-[clamp(1.625rem,1.125rem+2.5vw,2.25rem)] leading-tight font-semibold tracking-tight",
  /** Section heading (`h2`). */
  heading: "text-xl leading-snug font-semibold tracking-tight sm:text-2xl",
  /** Heading inside a section (`h3`). */
  subheading: "text-base leading-7 font-semibold text-[var(--text)]",
  /** Running text, kept to a readable line length. */
  body: "max-w-[42rem] text-base leading-[1.85] text-[var(--text-2)] [overflow-wrap:break-word] sm:text-reading",
  /** Short supporting text: captions, list descriptions, notes under a block. */
  caption: "text-sm leading-6 text-[var(--muted)]",
  /** Small label above a block ("Input", "Contents"). */
  label: "text-sm font-medium text-[var(--muted)]",
  /** Bulleted list inside `body`. */
  list: "list-disc space-y-2 pl-5 marker:text-[var(--muted)]",
  /** Numbered steps inside `body`. */
  steps:
    "list-decimal space-y-3 pl-5 marker:font-semibold marker:text-[var(--muted)]",
  /** Rows separated by hairlines (link lists and accordions). */
  rows: "divide-y divide-[var(--hair)]",
  /** Code inside running text (`\\input`, `x=1cm`). */
  inlineCode:
    "rounded-md bg-[var(--fill)] px-1 py-0.5 font-mono text-[0.9em] text-[var(--text)] [overflow-wrap:anywhere]",
  /** A line in the interactive inputs beside diagrams. */
  exampleCode:
    "min-w-0 overflow-x-auto font-mono text-sm leading-9 text-[var(--text)] touch:leading-[2.75rem]",
  activeLine:
    "bg-[var(--accent-fill)] text-[var(--accent-text)] font-semibold underline decoration-[var(--control-accent)] underline-offset-4",
  /** Code or input that readers can copy. */
  code: "overflow-x-auto rounded-lg bg-[var(--fill)] px-3 py-2 font-mono text-sm leading-7 text-[var(--text)]",
  /** A screenshot or picture on the page. */
  picture: "rounded-xl border border-[var(--line)]",
  /** Text link in running text and link lines. Neutral color, underlined. */
  link: cn(
    focusRing,
    "rounded-sm font-medium text-[var(--text)] underline decoration-[var(--muted)] decoration-1 underline-offset-4 transition-colors hover:decoration-current",
  ),
  /** Standalone link to another page or place ("All articles →", footer links). */
  quietLink: cn(
    focusRing,
    "inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-[var(--text-2)] underline-offset-4 transition-colors hover:text-[var(--text)] hover:underline",
  ),
  /** A section on the contents path. */
  contentsLink: cn(
    focusRing,
    "ge-focus-inset relative flex min-h-11 items-center rounded-lg py-2 pr-2 pl-8 text-sm leading-6 [overflow-wrap:anywhere] text-[var(--text-2)] transition-colors hover:bg-[var(--fill)] hover:text-[var(--text)] lg:min-h-10",
    current,
  ),
  /** Added to `action` for a link that can be the current page. */
  current,
  /** Added to `action` while it reports success. */
  done: "text-[var(--accent-text)]",
  /** Quiet button-like link or button in the header, footer, and examples. */
  action: cn(
    focusRing,
    "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--fill)] hover:text-[var(--text)] active:bg-[var(--fill-2)]",
  ),
} as const;

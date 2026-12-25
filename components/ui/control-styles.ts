import { cn } from "@/lib/utils";

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

/** For items inside a menu or groove, where an outer ring would touch the edge. */
export const focusRingInset =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)]";

export const pressFeedback =
  "enabled:not-aria-disabled:active:[background-image:linear-gradient(color-mix(in_srgb,currentColor_10%,transparent),color-mix(in_srgb,currentColor_10%,transparent))] motion-reduce:transition-none";

// Text fields are white with --control-border, which keeps 3:1 contrast on every
// surface. Focus thickens that border instead of adding a ring around it.
export const fieldSurface =
  "border border-[var(--control-border)] bg-[var(--panel-solid)] transition-colors hover:border-[var(--muted)]";
export const fieldFocusWithin =
  "focus-within:border-[var(--focus)] focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-[var(--focus)]";

export const fieldLabel =
  "min-w-0 text-control font-medium [overflow-wrap:anywhere] text-[var(--muted)]";

export const controlIcon =
  "[&_.lucide]:shrink-0 [&_.lucide]:[stroke-width:1.75]";
export const rowControl =
  "flex items-center gap-2.5 rounded-lg text-left text-control font-medium transition-colors touch:min-h-11 [&_.lucide]:shrink-0 [&_.lucide]:[stroke-width:1.75]";

/** Lines a panel row's text up with the panel labels; only its hover fill reaches past them. */
export const rowBleed = "-mx-1 w-[calc(100%+0.5rem)] px-1";

/** The groove behind a set of mutually exclusive options (Segment, slider presets). */
export const segmentTrack =
  "grid min-w-0 auto-cols-[minmax(0,1fr)] grid-flow-col gap-0.5 rounded-lg bg-[var(--fill)] p-0.5";

/** One option inside `segmentTrack`; the selected one has the same accent fill as a toolbar mode. */
export function segmentItem(selected: boolean) {
  return cn(
    "flex min-w-0 items-center justify-center rounded-md px-0.5 text-control transition-colors touch:min-h-11",
    focusRingInset,
    pressFeedback,
    selected
      ? "bg-[var(--accent-fill)] font-semibold text-[var(--accent-text)]"
      : "font-medium text-[var(--muted)] hover:bg-[var(--fill-2)] hover:text-[var(--text)]",
  );
}

/**
 * Split button: a main action joined to a small menu trigger, read as one unit.
 * Wrap both in `splitGroup(active)` (shared hover and active fill), put
 * `splitStart` on the main button and `splitEnd(active)` on the trigger. The
 * seam between the halves only shows while active, like other "label ⌄" buttons.
 */
export function splitGroup(active: boolean) {
  return cn(
    "flex items-stretch rounded-lg transition-colors",
    active ? "bg-[var(--accent-fill)]" : "hover:bg-[var(--fill)]",
  );
}
export const splitStart = "rounded-r-none touch:rounded-r-none";
export function splitEnd(active: boolean) {
  return cn(
    "rounded-l-none touch:rounded-l-none",
    active &&
      "border-l border-[color-mix(in_srgb,currentColor_24%,transparent)]",
  );
}

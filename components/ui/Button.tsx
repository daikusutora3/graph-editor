import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { TooltipSide } from "./tooltip-position";

export type { TooltipSide } from "./tooltip-position";

import { controlIcon, focusRing, pressFeedback } from "./control-styles";

/**
 * Button looks. Every button is borderless; emphasis comes from the fill.
 * - primary: the one main action of a view (accent fill)
 * - secondary: other actions, choices in footers and cards (soft fill)
 * - choice: one option among several shown together (soft fill, accent when active)
 * - ghost: actions inside toolbars, bars, and rows (no fill until hover)
 * - danger / danger-ghost: destructive action as a soft fill / inside a toolbar
 * - success / warning: transient result of an action (copied, blocked)
 * - disabled: keeps the soft-fill shape for buttons that stay focusable
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "choice"
  | "ghost"
  | "danger"
  | "danger-ghost"
  | "success"
  | "warning"
  | "disabled";

export type ButtonSize = "sm" | "md" | "lg";

const variantClass: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--primary)] font-semibold text-[var(--primary-text)] hover:bg-[var(--primary-hover)]",
  secondary:
    "bg-[var(--fill)] font-medium text-[var(--text)] hover:bg-[var(--fill-2)]",
  choice:
    "bg-[var(--fill)] font-medium text-[var(--text-2)] hover:bg-[var(--fill-2)] hover:text-[var(--text)]",
  ghost:
    "bg-transparent font-medium text-[var(--text-2)] hover:bg-[var(--fill)] hover:text-[var(--text)]",
  danger:
    "bg-[var(--danger-fill)] font-semibold text-[var(--danger)] hover:bg-[var(--danger-fill-2)]",
  "danger-ghost":
    "bg-transparent font-medium text-[var(--danger)] hover:bg-[var(--danger-fill)]",
  success: "bg-[var(--success)] font-semibold text-[var(--success-text)]",
  warning: "bg-[var(--warning)] font-semibold text-[var(--warning-text)]",
  disabled:
    "cursor-default bg-[var(--fill)] font-medium text-[var(--text-disabled)]",
};

/** Filled looks keep their fill when natively disabled; transparent looks stay transparent. */
const filledVariants = new Set<ButtonVariant>([
  "primary",
  "secondary",
  "choice",
  "danger",
  "success",
  "warning",
  "disabled",
]);

const sizeClass: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 px-2.5 text-xs touch:h-11 touch:px-3",
  md: "h-9 gap-1.5 px-2.5 text-control touch:h-11 touch:px-3",
  lg: "h-10 gap-2 px-3.5 text-control touch:h-11",
};

const wrapSizeClass: Record<ButtonSize, string> = {
  sm: "min-h-8 gap-1.5 px-2.5 py-2 text-xs touch:min-h-11 touch:px-3",
  md: "min-h-9 gap-1.5 px-2.5 py-2 text-control touch:min-h-11 touch:px-3",
  lg: "min-h-10 gap-2 px-3.5 py-2 text-control touch:min-h-11 touch:gap-1.5 touch:px-2.5",
};

type TooltipProps = {
  tooltip?: string;
  tooltipSide?: TooltipSide;
};

export type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> &
  TooltipProps & {
    active?: boolean;
    /** Set on buttons that open a panel or menu: gray fill, so blue stays the current mode. */
    expanded?: boolean;
    size?: ButtonSize;
    variant?: ButtonVariant;

    wrap?: boolean;

    layout?: ButtonLayout;
    type?: "button" | "submit";
  };

function tooltipAttributes(tooltip?: string, side?: TooltipSide) {
  return tooltip
    ? {
        "data-tooltip": tooltip,
        "data-tooltip-side": side === "bottom" ? undefined : side,
      }
    : {};
}

function disabledClass(variant: ButtonVariant) {
  return filledVariants.has(variant)
    ? "disabled:cursor-default disabled:bg-[var(--fill)] disabled:text-[var(--text-disabled)] disabled:opacity-100 disabled:hover:bg-[var(--fill)]"
    : "disabled:cursor-default disabled:text-[var(--text-disabled)] disabled:hover:bg-transparent";
}

/** Class list for something that should look exactly like a Button (e.g. a link). */
export type ButtonLayout = "inline" | "compact" | "stacked";

const layoutClass: Record<Exclude<ButtonLayout, "inline">, string> = {
  /** Grid tiles that may wrap their label (ChoiceButton). */
  compact:
    "min-h-10 min-w-0 gap-1.5 px-2 py-2 text-control [overflow-wrap:anywhere] whitespace-normal touch:min-h-11",
  /** Icon above a short label, for mobile bars. */
  stacked:
    "h-11 min-w-11 flex-col gap-1 px-1.5 text-xs leading-none whitespace-nowrap",
};

export function buttonClass({
  active = false,
  expanded = false,
  layout = "inline",
  size = "md",
  variant = "ghost",
  wrap = false,
}: {
  active?: boolean;
  expanded?: boolean;
  layout?: ButtonLayout;
  size?: ButtonSize;
  variant?: ButtonVariant;
  wrap?: boolean;
} = {}) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent transition-colors",
    focusRing,
    variant !== "disabled" && pressFeedback,
    controlIcon,
    layout !== "inline"
      ? layoutClass[layout]
      : wrap
        ? cn(
            wrapSizeClass[size],
            "min-w-0 [overflow-wrap:anywhere] whitespace-normal",
          )
        : cn(sizeClass[size], "whitespace-nowrap"),
    active
      ? "bg-[var(--accent-fill)] font-semibold text-[var(--accent-text)]"
      : expanded
        ? "bg-[var(--fill-2)] font-medium text-[var(--text)]"
        : variantClass[variant],
  );
}

export function Button({
  active = false,
  children,
  className,
  expanded,
  layout = "inline",
  size = "md",
  tooltip,
  tooltipSide,
  type = "button",
  variant = "ghost",
  wrap = false,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-expanded={expanded}
      {...tooltipAttributes(tooltip, tooltipSide)}
      {...props}
      className={cn(
        buttonClass({ active, expanded, layout, size, variant, wrap }),
        disabledClass(variant),
        className,
      )}
    >
      {children}
    </button>
  );
}

export type IconButtonProps = Omit<
  ButtonProps,
  "expanded" | "size" | "wrap" | "layout" | "variant"
> & {
  label: string;
  /** xs (24px) is for actions inside a field; touch layouts always get 44px. */
  size?: "xs" | "sm" | "md" | "lg";
  variant?: "ghost" | "danger";
  children: ReactNode;
};

export function IconButton({
  active = false,
  children,
  className,
  label,
  size = "lg",
  tooltip,
  tooltipSide,
  variant = "ghost",
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      {...tooltipAttributes(tooltip ?? label, tooltipSide)}
      {...props}
      className={cn(
        "grid shrink-0 place-items-center transition-colors",
        focusRing,
        pressFeedback,
        "touch:size-11 touch:rounded-lg",
        controlIcon,
        size === "xs" && "size-6 rounded-sm",
        size === "sm" && "size-8 rounded-lg",
        size === "md" && "size-9 rounded-lg",
        size === "lg" && "size-10 rounded-lg",
        active
          ? "bg-[var(--accent-fill)] text-[var(--accent-text)]"
          : variantClass[variant === "danger" ? "danger-ghost" : "ghost"],
        disabledClass("ghost"),
        className,
      )}
    >
      {children}
    </button>
  );
}

"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { Redo2, Undo2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FieldHistory } from "../../adapters/browser/text-field";
import type { EditorPanel } from "../../core/view/types";
import { useI18n } from "../../i18n/I18nProvider";
import { shortcutKeys, type ShortcutPlatform } from "../../i18n/shortcuts";
import {
  canRedoAtom,
  canUndoAtom,
  redoAtom,
  undoAtom,
} from "../../shell/state/history-atoms";
import { Button, IconButton, type ButtonProps } from "@/components/ui/controls";

export const TOP_BAR_HEIGHT = "min-h-bar py-1";

export const toolbarSurface =
  "ge-panel pointer-events-auto flex items-center rounded-bar";

export function Divider({ tall = false }: { tall?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "shrink-0 bg-[var(--line)]",
        tall ? "mx-0.5 h-6 w-px" : "mx-1 h-6 w-px",
      )}
    />
  );
}

/** A button in a stacked bar. `above` marks the bar at the bottom of phones. */
export function StackedButton({
  above = false,
  captionClass,
  className,
  icon: Icon,
  label,
  panelTrigger,
  text = label,
  tooltip = label,
  tooltipSide = above ? "top" : "bottom",
  ...props
}: Omit<ButtonProps, "children" | "layout" | "size" | "variant"> & {
  above?: boolean;
  /** Hides the caption where the bar would not fit, leaving the tooltip. */
  captionClass?: string;
  icon: LucideIcon;
  label: string;
  panelTrigger?: EditorPanel;
  /** A shorter caption than the accessible name. */
  text?: string;
}) {
  return (
    <Button
      aria-label={label}
      data-editor-panel-trigger={panelTrigger}
      layout="stacked"
      tooltip={tooltip}
      tooltipSide={tooltipSide}
      {...props}
      className={className}
    >
      <Icon className="size-icon-lg" aria-hidden="true" />
      <span className={captionClass}>{text}</span>
    </Button>
  );
}

export function HistoryButtons({
  above,
  captionClass,
  field,
  iconOnly,
  platform,
}: {
  above?: boolean;
  captionClass?: string;
  field?: FieldHistory;
  iconOnly?: boolean;
  platform?: ShortcutPlatform;
}) {
  const { messages } = useI18n();
  const canUndo = useAtomValue(canUndoAtom);
  const canRedo = useAtomValue(canRedoAtom);
  const onUndo = useSetAtom(undoAtom);
  const onRedo = useSetAtom(redoAtom);
  const keys = platform && shortcutKeys[platform];
  const actions = [
    ["undo", Undo2, canUndo || !!field?.undo, field?.undo ?? onUndo],
    ["redo", Redo2, canRedo || !!field?.redo, field?.redo ?? onRedo],
  ] as const;

  return actions.map(([action, Icon, enabled, onClick]) => {
    const label = messages.toolbar[action];
    const tooltip = keys ? `${label} (${keys[action]})` : label;
    return iconOnly ? (
      <IconButton
        key={action}
        className="size-11"
        disabled={!enabled}
        label={label}
        tooltip={tooltip}
        onClick={onClick}
      >
        <Icon className="size-4" aria-hidden="true" />
      </IconButton>
    ) : (
      <StackedButton
        key={action}
        above={above}
        captionClass={captionClass}
        disabled={!enabled}
        icon={Icon}
        label={label}
        tooltip={tooltip}
        onClick={onClick}
      />
    );
  });
}

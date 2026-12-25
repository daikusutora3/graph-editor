"use client";

import { Redo2, Undo2, type LucideIcon } from "lucide-react";

import { Button, type ButtonProps } from "@/components/ui/controls";

import { useI18n } from "../../i18n/I18nProvider";
import type { EditorPanel } from "../../shell/state/editor-layout";
import { withShortcut } from "../hooks/shortcut-platform";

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

export function StackedHistoryButtons({
  above = false,
  canRedo,
  canUndo,
  captionClass,
  redoShortcut,
  undoShortcut,
  onRedo,
  onUndo,
}: {
  above?: boolean;
  canRedo: boolean;
  canUndo: boolean;
  captionClass?: string;
  redoShortcut?: string;
  undoShortcut?: string;
  onRedo: () => void;
  onUndo: () => void;
}) {
  const { messages } = useI18n();

  return (
    <>
      <StackedButton
        above={above}
        captionClass={captionClass}
        disabled={!canUndo}
        icon={Undo2}
        label={messages.toolbar.undo}
        tooltip={withShortcut(messages.toolbar.undo, undoShortcut)}
        onClick={onUndo}
      />
      <StackedButton
        above={above}
        captionClass={captionClass}
        disabled={!canRedo}
        icon={Redo2}
        label={messages.toolbar.redo}
        tooltip={withShortcut(messages.toolbar.redo, redoShortcut)}
        onClick={onRedo}
      />
    </>
  );
}

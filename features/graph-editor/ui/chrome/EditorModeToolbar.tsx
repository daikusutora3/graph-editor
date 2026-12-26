"use client";

import { LayoutGrid, Redo2, SlidersHorizontal, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "../../i18n/I18nProvider";
import type { EditorPanel } from "../../shell/state/editor-layout";
import type { EditorMode } from "../../shell/state/editor-state";
import {
  Button,
  IconButton,
  Kbd,
  splitGroup,
  splitStart,
} from "@/components/ui/controls";
import { editorModes } from "./editor-chrome-state";
import { RangeSelectionMenu } from "./RangeSelectionMenu";
import { useShortcutPlatform, withShortcut } from "../hooks/shortcut-platform";
import {
  StackedButton,
  StackedHistoryButtons,
  TOP_BAR_HEIGHT,
  toolbarSurface,
  Divider,
} from "./ToolbarButtons";

export type ToolbarSharedProps = {
  canRedo: boolean;
  canUndo: boolean;
  mode: EditorMode;
  panel: EditorPanel | null;
  redoShortcut?: string;
  undoShortcut?: string;
  onModeChange: (mode: EditorMode) => void;
  onRedo: () => void;
  onTogglePanel: (panel: EditorPanel) => void;
  onUndo: () => void;
};

const TOOLBAR_LABEL = "hidden @min-[40rem]/top-toolbar:inline";

export function DesktopToolbar({
  canRedo,
  canUndo,
  mode,
  panel,
  redoShortcut,
  undoShortcut,
  onModeChange,
  onRedo,
  onTogglePanel,
  onUndo,
}: ToolbarSharedProps) {
  const { messages } = useI18n();
  const showRangeMenu = useShortcutPlatform() !== "touch";
  const modeButtonClass =
    "h-11 w-[44px] min-w-[44px] px-0 text-control @min-[40rem]/top-toolbar:w-auto @min-[40rem]/top-toolbar:gap-2 @min-[40rem]/top-toolbar:pr-2.5 @min-[40rem]/top-toolbar:pl-3";

  return (
    <div
      role="toolbar"
      aria-label={messages.chrome.toolbar}
      data-editor-chrome-control="true"
      className={cn(
        toolbarSurface,
        TOP_BAR_HEIGHT,
        "max-w-full flex-nowrap gap-[2px] px-[6px]",
      )}
    >
      {editorModes.map(({ mode: itemMode, keyHint, icon: Icon }) => (
        <div
          key={itemMode}
          className={cn(
            "flex items-center",
            itemMode === "select" &&
              showRangeMenu &&
              splitGroup(mode === "select"),
          )}
        >
          <Button
            active={mode === itemMode}
            aria-label={messages.toolbar.modes[itemMode].label}
            aria-pressed={mode === itemMode}
            tooltip={`${messages.toolbar.modes[itemMode].tooltip} (${keyHint})`}
            className={cn(
              modeButtonClass,
              itemMode === "select" &&
                showRangeMenu &&
                cn(splitStart, "@min-[40rem]/top-toolbar:pr-2"),
            )}
            onClick={() => onModeChange(itemMode)}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className={TOOLBAR_LABEL}>
              {messages.toolbar.modes[itemMode].label}
            </span>
            <span className="hidden @min-[48rem]/top-toolbar:inline-flex">
              <Kbd>{keyHint}</Kbd>
            </span>
          </Button>
          {itemMode === "select" ? (
            <RangeSelectionMenu onOpen={() => onModeChange("select")} />
          ) : null}
        </div>
      ))}
      <Divider />
      <IconButton
        className="size-11"
        disabled={!canUndo}
        label={messages.toolbar.undo}
        tooltip={withShortcut(messages.toolbar.undo, undoShortcut)}
        onClick={onUndo}
      >
        <Undo2 className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        className="size-11"
        disabled={!canRedo}
        label={messages.toolbar.redo}
        tooltip={withShortcut(messages.toolbar.redo, redoShortcut)}
        onClick={onRedo}
      >
        <Redo2 className="size-4" aria-hidden="true" />
      </IconButton>
      <Divider />
      <Button
        expanded={panel === "layouts"}
        aria-label={messages.chrome.layouts}
        data-editor-panel-trigger="layouts"
        tooltip={`${messages.chrome.layouts} (L)`}
        className={modeButtonClass}
        onClick={() => onTogglePanel("layouts")}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
        <span className={TOOLBAR_LABEL}>{messages.chrome.layouts}</span>
      </Button>
      <Button
        expanded={panel === "settings"}
        aria-label={messages.chrome.settings}
        data-editor-panel-trigger="settings"
        tooltip={`${messages.chrome.settings} (,)`}
        className={modeButtonClass}
        onClick={() => onTogglePanel("settings")}
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        <span className={TOOLBAR_LABEL}>{messages.chrome.settings}</span>
      </Button>
    </div>
  );
}

/**
 * The toolbar of medium-width windows. It has the same buttons as the desktop
 * one, with their names below the icons.
 */
export function CompactToolbar({
  canRedo,
  canUndo,
  mode,
  panel,
  redoShortcut,
  undoShortcut,
  onModeChange,
  onRedo,
  onTogglePanel,
  onUndo,
}: ToolbarSharedProps) {
  const { messages } = useI18n();
  const captionClass = "@max-[24rem]/top-toolbar:hidden";

  return (
    <div
      role="toolbar"
      aria-label={messages.chrome.toolbar}
      data-editor-chrome-control="true"
      className={cn(
        toolbarSurface,
        TOP_BAR_HEIGHT,
        "max-w-full flex-nowrap gap-[2px] px-[6px]",
      )}
    >
      <StackedModeButtons
        captionClass={captionClass}
        mode={mode}
        onModeChange={onModeChange}
      />
      <Divider />
      <StackedHistoryButtons
        canRedo={canRedo}
        canUndo={canUndo}
        captionClass={captionClass}
        redoShortcut={redoShortcut}
        undoShortcut={undoShortcut}
        onRedo={onRedo}
        onUndo={onUndo}
      />
      <Divider />
      <StackedButton
        captionClass={captionClass}
        expanded={panel === "layouts"}
        icon={LayoutGrid}
        label={messages.chrome.layouts}
        panelTrigger="layouts"
        tooltip={`${messages.chrome.layouts} (L)`}
        onClick={() => onTogglePanel("layouts")}
      />
      <StackedButton
        captionClass={captionClass}
        expanded={panel === "settings"}
        icon={SlidersHorizontal}
        label={messages.chrome.settings}
        panelTrigger="settings"
        tooltip={`${messages.chrome.settings} (,)`}
        onClick={() => onTogglePanel("settings")}
      />
    </div>
  );
}

export function StackedModeButtons({
  above = false,
  captionClass,
  mode,
  onModeChange,
}: Pick<ToolbarSharedProps, "mode" | "onModeChange"> & {
  above?: boolean;
  captionClass?: string;
}) {
  const { messages } = useI18n();
  const showRangeMenu = useShortcutPlatform() !== "touch";

  return editorModes.map(({ mode: itemMode, keyHint, icon }) => {
    const joined = itemMode === "select" && showRangeMenu;
    return (
      <div
        key={itemMode}
        className={cn(
          "flex shrink-0 items-center",
          joined && splitGroup(mode === "select"),
        )}
      >
        <StackedButton
          above={above}
          active={mode === itemMode}
          aria-pressed={mode === itemMode}
          captionClass={captionClass}
          className={cn(joined && splitStart)}
          icon={icon}
          label={messages.toolbar.modes[itemMode].label}
          tooltip={`${messages.toolbar.modes[itemMode].tooltip} (${keyHint})`}
          onClick={() => onModeChange(itemMode)}
        />
        {itemMode === "select" ? (
          <RangeSelectionMenu
            above={above}
            onOpen={() => onModeChange("select")}
          />
        ) : null}
      </div>
    );
  });
}

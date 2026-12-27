"use client";

import {
  Circle,
  LayoutGrid,
  MousePointer2,
  SlidersHorizontal,
  SplinePointer,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "../../i18n/I18nProvider";
import type {
  EditorLayout,
  EditorPanel,
  EditorMode,
} from "../../core/view/types";
import { Button, Kbd, splitGroup, splitStart } from "@/components/ui/controls";
import { RangeSelectionMenu } from "./RangeSelectionMenu";
import { toolKeys, type ShortcutPlatform } from "../../i18n/shortcuts";
import {
  HistoryButtons,
  StackedButton,
  TOP_BAR_HEIGHT,
  toolbarSurface,
  Divider,
} from "./ToolbarButtons";

export type ToolbarSharedProps = {
  mode: EditorMode;
  panel: EditorPanel | null;
  platform: ShortcutPlatform;
  onModeChange: (mode: EditorMode) => void;
  onTogglePanel: (panel: EditorPanel) => void;
};

const TOOLBAR_LABEL = "hidden @min-[40rem]/top-toolbar:inline";

const modeButtonClass =
  "h-11 w-[44px] min-w-[44px] px-0 text-control @min-[40rem]/top-toolbar:w-auto @min-[40rem]/top-toolbar:gap-2 @min-[40rem]/top-toolbar:pr-2.5 @min-[40rem]/top-toolbar:pl-3";
const compactCaption = "@max-[24rem]/top-toolbar:hidden";
const modes = [
  ["select", MousePointer2],
  ["node", Circle],
  ["edge", SplinePointer],
] as const;
const panels = [
  ["layouts", LayoutGrid],
  ["settings", SlidersHorizontal],
] as const;

export function EditorModeToolbar({
  wide,
  panel,
  onTogglePanel,
  ...props
}: ToolbarSharedProps & { wide: boolean }) {
  const { messages } = useI18n();
  const layout = wide ? "desktop" : "compact";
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
      <ModeButtons {...props} layout={layout} />
      <Divider />
      <HistoryButtons
        platform={props.platform}
        iconOnly={wide}
        captionClass={compactCaption}
      />
      <Divider />
      {panels.map(([id, Icon]) => {
        const label = messages.chrome[id];
        const tooltip = `${label} (${toolKeys[id]})`;
        return wide ? (
          <Button
            key={id}
            expanded={panel === id}
            aria-label={label}
            data-editor-panel-trigger={id}
            tooltip={tooltip}
            className={modeButtonClass}
            onClick={() => onTogglePanel(id)}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className={TOOLBAR_LABEL}>{label}</span>
          </Button>
        ) : (
          <StackedButton
            key={id}
            captionClass={compactCaption}
            expanded={panel === id}
            icon={Icon}
            label={label}
            panelTrigger={id}
            tooltip={tooltip}
            onClick={() => onTogglePanel(id)}
          />
        );
      })}
    </div>
  );
}

export function ModeButtons({
  layout,
  mode,
  platform,
  onModeChange,
}: Pick<ToolbarSharedProps, "mode" | "onModeChange" | "platform"> & {
  layout: EditorLayout;
}) {
  const { messages } = useI18n();
  const wide = layout === "desktop";
  return modes.map(([item, Icon]) => {
    const joined = item === "select" && platform !== "touch";
    const active = mode === item;
    const copy = messages.toolbar.modes[item];
    const key = toolKeys[item];
    const tooltip = `${copy.tooltip} (${key})`;
    return (
      <div
        key={item}
        className={cn(
          wide ? "flex items-center" : "flex shrink-0 items-center",
          joined && splitGroup(active),
        )}
      >
        {wide ? (
          <Button
            active={active}
            aria-label={copy.label}
            aria-pressed={active}
            tooltip={tooltip}
            className={cn(
              modeButtonClass,
              joined && cn(splitStart, "@min-[40rem]/top-toolbar:pr-2"),
            )}
            onClick={() => onModeChange(item)}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className={TOOLBAR_LABEL}>{copy.label}</span>
            <span className="hidden @min-[48rem]/top-toolbar:inline-flex">
              <Kbd>{key}</Kbd>
            </span>
          </Button>
        ) : (
          <StackedButton
            above={layout === "mobile"}
            active={active}
            aria-pressed={active}
            captionClass={layout === "compact" ? compactCaption : undefined}
            className={cn(joined && splitStart)}
            icon={Icon}
            label={copy.label}
            tooltip={tooltip}
            onClick={() => onModeChange(item)}
          />
        )}
        {joined ? (
          <RangeSelectionMenu
            platform={platform}
            above={layout === "mobile"}
            onOpen={() => onModeChange("select")}
          />
        ) : null}
      </div>
    );
  });
}

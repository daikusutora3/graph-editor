"use client";

import {
  Camera,
  Download,
  FileInput,
  Moon,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "../../i18n/I18nProvider";
import type { Messages } from "../../i18n/messages";
import type { EditorPanel } from "../../core/view/types";
import { Button, IconButton } from "@/components/ui/controls";
import type { ThemeMode } from "@/lib/theme";
import { preloadFilePanels } from "./DeferredFilePanels";
import {
  StackedButton,
  TOP_BAR_HEIGHT,
  toolbarSurface,
  Divider,
} from "./ToolbarButtons";

export type ActionRailProps = {
  panel: EditorPanel | null;
  onTogglePanel: (panel: EditorPanel) => void;
  onOpenStarter: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
};

export function EditorActionRail({
  panel,
  onTogglePanel,
  onOpenStarter,
  theme,
  onToggleTheme,
  captionClass,
}: ActionRailProps & { captionClass?: string }) {
  const { messages } = useI18n();
  const stacked = captionClass !== undefined;
  const controls = [
    {
      panelTrigger: "starter",
      icon: FileInput,
      label: messages.chrome.openStarter,
      shortLabel: messages.chrome.load,
      onClick: onOpenStarter,
    },
    {
      panelTrigger: "export",
      icon: Download,
      label: messages.chrome.export,
      shortLabel: undefined,
      onClick: () => onTogglePanel("export"),
    },
    {
      panelTrigger: "png",
      icon: Camera,
      label: messages.chrome.png,
      shortLabel: messages.chrome.pngShort,
      onClick: () => onTogglePanel("png"),
    },
  ] as const;

  return (
    <div
      data-editor-chrome-control="true"
      className={cn(
        toolbarSurface,
        TOP_BAR_HEIGHT,
        stacked
          ? "max-w-full flex-nowrap gap-[2px] justify-self-end px-[4px]"
          : "gap-[2px] justify-self-end px-[6px]",
      )}
    >
      {stacked ? (
        <StackedButton
          captionClass={captionClass}
          icon={theme === "dark" ? Sun : Moon}
          label={themeLabel(theme, messages)}
          text={messages.chrome.theme}
          tooltipSide="bottom-end"
          onClick={onToggleTheme}
        />
      ) : (
        <>
          <ThemeButton theme={theme} onClick={onToggleTheme} />
          <Divider />
        </>
      )}
      {controls.map(({ shortLabel, ...control }) =>
        stacked ? (
          <StackedButton
            key={control.panelTrigger}
            {...control}
            onPointerEnter={preloadFilePanels}
            onFocus={preloadFilePanels}
            captionClass={captionClass}
            expanded={panel === control.panelTrigger}
            text={shortLabel}
            tooltipSide="bottom-end"
          />
        ) : (
          <RailButton
            key={control.panelTrigger}
            {...control}
            expanded={panel === control.panelTrigger}
            shortLabel={shortLabel}
          />
        ),
      )}
    </div>
  );
}

function themeLabel(theme: ThemeMode, messages: Messages) {
  return theme === "dark"
    ? messages.common.switchLightMode
    : messages.common.switchDarkMode;
}

function ThemeButton({
  theme,
  onClick,
}: {
  theme: ThemeMode;
  onClick: () => void;
}) {
  const { messages } = useI18n();
  const Icon = theme === "dark" ? Sun : Moon;

  return (
    <IconButton
      className="size-11"
      label={themeLabel(theme, messages)}
      tooltipSide="bottom-end"
      onClick={onClick}
    >
      <Icon className="size-4" aria-hidden="true" />
    </IconButton>
  );
}

function RailButton({
  expanded,
  icon: Icon,
  label,
  panelTrigger,
  shortLabel,
  onClick,
}: {
  expanded: boolean;
  icon: LucideIcon;
  label: string;
  panelTrigger: EditorPanel;
  shortLabel?: string;
  onClick: () => void;
}) {
  return (
    <Button
      expanded={expanded}
      onPointerEnter={preloadFilePanels}
      onFocus={preloadFilePanels}
      aria-label={label}
      data-editor-panel-trigger={panelTrigger}
      tooltip={label}
      tooltipSide="bottom-end"
      className="h-11 w-[44px] min-w-[44px] gap-[7px] px-0 text-control @min-[76rem]/editor:w-auto @min-[76rem]/editor:pr-3 @min-[76rem]/editor:pl-2.5"
      onClick={onClick}
    >
      <Icon className="size-4" aria-hidden="true" />
      <span className="hidden @min-[76rem]/editor:inline">
        {shortLabel ?? label}
      </span>
    </Button>
  );
}

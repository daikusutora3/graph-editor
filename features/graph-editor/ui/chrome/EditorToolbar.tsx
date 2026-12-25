"use client";

import {
  Camera,
  ChevronDown,
  Download,
  FileInput,
  LayoutGrid,
  Moon,
  Redo2,
  SlidersHorizontal,
  Sun,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import type { Messages } from "../../i18n/messages";
import type { EditorPanel } from "../../shell/state/editor-layout";
import type { EditorMode } from "../../shell/state/editor-state";
import { BrandLogo } from "../brand/BrandLogo";
import {
  Button,
  IconButton,
  Kbd,
  focusRing,
  pressFeedback,
  splitGroup,
  splitStart,
  type ButtonProps,
} from "@/components/ui/controls";
import type { ThemeMode } from "../theme/theme";
import { editorModes } from "./editor-chrome-state";
import { RangeSelectionMenu } from "./RangeSelectionMenu";
import { useShortcutPlatform } from "../hooks/shortcut-platform";
import { useEditorChromeBounds } from "./editor-chrome-bounds";

type ToolbarSharedProps = {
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

type ThemeProps = {
  theme: ThemeMode;
  onToggleTheme: () => void;
};

const TOP_BAR_HEIGHT = "min-h-bar py-1";
const TOOLBAR_LABEL = "hidden @min-[40rem]/top-toolbar:inline";

const floating = "ge-panel pointer-events-auto flex items-center rounded-bar";

export function DesktopTopRow({
  onOpenStarter,
  wide,
  ...props
}: ToolbarSharedProps &
  ThemeProps & {
    onOpenStarter: () => void;
    /** Labels sit beside the icons only when there is room, below otherwise. */
    wide: boolean;
  }) {
  const boundsRef = useEditorChromeBounds("top");
  return (
    <div
      ref={boundsRef}
      data-editor-chrome-top
      className={cn(
        "pointer-events-none absolute inset-x-[16px] top-[16px] z-[70] grid items-start gap-[12px]",
        "grid-cols-[auto_minmax(0,1fr)_auto]",
      )}
    >
      <BrandPill
        mobile={false}
        open={props.panel === "app"}
        wide={wide}
        onClick={() => props.onTogglePanel("app")}
      />
      <div className="@container/top-toolbar flex min-w-0 justify-center">
        {wide ? <DesktopToolbar {...props} /> : <CompactToolbar {...props} />}
      </div>
      {wide ? (
        <DesktopRightRail {...props} onOpenStarter={onOpenStarter} />
      ) : (
        <StackedRail
          {...props}
          captionClass="@max-[48rem]/editor:hidden"
          onOpenStarter={onOpenStarter}
        />
      )}
    </div>
  );
}

export function MobileTopRow({
  onOpenStarter,
  ...props
}: Pick<ToolbarSharedProps, "panel" | "onTogglePanel"> &
  ThemeProps & { onOpenStarter: () => void }) {
  const boundsRef = useEditorChromeBounds("top");
  return (
    <div
      ref={boundsRef}
      data-editor-chrome-top
      className="pointer-events-none absolute inset-x-[12px] top-3 z-[70] flex flex-wrap items-start justify-between gap-[12px]"
    >
      <BrandPill
        mobile
        open={props.panel === "app"}
        wide={false}
        onClick={() => props.onTogglePanel("app")}
      />
      <StackedRail
        {...props}
        captionClass="@max-[18rem]/editor:hidden"
        onOpenStarter={onOpenStarter}
      />
    </div>
  );
}

function BrandPill({
  mobile,
  open,
  onClick,
  wide,
}: {
  mobile: boolean;
  open: boolean;
  onClick: () => void;
  wide: boolean;
}) {
  const { messages } = useI18n();

  return (
    <button
      type="button"
      data-editor-chrome-control="true"
      data-editor-panel-trigger="app"
      aria-label={messages.appMenu.open}
      aria-expanded={open}
      aria-haspopup="menu"
      data-tooltip={messages.appMenu.label}
      onClick={onClick}
      className={cn(
        floating,
        focusRing,
        pressFeedback,
        "gap-[8px] justify-self-start pr-[12px] pl-[10px] text-[var(--text)] transition-colors hover:border-[var(--faint)] @max-[21rem]/editor:pr-[10px]",
        TOP_BAR_HEIGHT,
        open && "border-[var(--faint)]",
      )}
    >
      <BrandLogo size={22} />
      <span
        translate="no"
        className={cn(
          "text-sm font-bold whitespace-nowrap",
          wide
            ? "@max-[76rem]/editor:hidden"
            : mobile
              ? "@max-[599px]/editor:hidden"
              : "@max-[56rem]/editor:hidden",
        )}
      >
        {messages.app.title}
      </span>
      <ChevronDown
        className={cn(
          // The narrowest phones need its width to keep the bar on one row.
          "size-[13px] text-[var(--muted)] transition-transform @max-[21rem]/editor:hidden",
          open && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
  );
}

function DesktopToolbar({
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
        floating,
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
        <Chevron className={TOOLBAR_LABEL} />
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
        <Chevron className={TOOLBAR_LABEL} />
      </Button>
    </div>
  );
}

/**
 * The toolbar of medium-width windows. It has the same buttons as the desktop
 * one, with their names below the icons.
 */
function CompactToolbar({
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
        floating,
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

function DesktopRightRail({
  panel,
  theme,
  onOpenStarter,
  onToggleTheme,
  onTogglePanel,
}: Pick<ToolbarSharedProps, "panel" | "onTogglePanel"> &
  ThemeProps & { onOpenStarter: () => void }) {
  const { messages } = useI18n();

  return (
    <div
      data-editor-chrome-control="true"
      className={cn(
        floating,
        TOP_BAR_HEIGHT,
        "gap-[2px] justify-self-end px-[6px]",
      )}
    >
      <ThemeButton theme={theme} onClick={onToggleTheme} />
      <Divider />
      <RailButton
        expanded={panel === "starter"}
        panelTrigger="starter"
        icon={FileInput}
        label={messages.chrome.openStarter}
        shortLabel={messages.chrome.load}
        onClick={onOpenStarter}
      />
      <RailButton
        expanded={panel === "export"}
        panelTrigger="export"
        icon={Download}
        label={messages.chrome.export}
        onClick={() => onTogglePanel("export")}
      />
      <RailButton
        expanded={panel === "png"}
        panelTrigger="png"
        icon={Camera}
        label={messages.chrome.png}
        shortLabel={messages.chrome.pngShort}
        onClick={() => onTogglePanel("png")}
      />
    </div>
  );
}

/** Theme and file actions with their names below the icons. */
function StackedRail({
  captionClass,
  panel,
  theme,
  onOpenStarter,
  onToggleTheme,
  onTogglePanel,
}: Pick<ToolbarSharedProps, "panel" | "onTogglePanel"> &
  ThemeProps & { captionClass: string; onOpenStarter: () => void }) {
  const { messages } = useI18n();

  return (
    <div
      data-editor-chrome-control="true"
      className={cn(
        floating,
        TOP_BAR_HEIGHT,
        "max-w-full flex-nowrap gap-[2px] justify-self-end px-[4px]",
      )}
    >
      <StackedButton
        icon={theme === "dark" ? Sun : Moon}
        label={themeLabel(theme, messages)}
        text={messages.chrome.theme}
        tooltipSide="bottom-end"
        onClick={onToggleTheme}
      />
      <StackedButton
        captionClass={captionClass}
        expanded={panel === "starter"}
        icon={FileInput}
        label={messages.chrome.openStarter}
        panelTrigger="starter"
        text={messages.chrome.load}
        tooltipSide="bottom-end"
        onClick={onOpenStarter}
      />
      <StackedButton
        captionClass={captionClass}
        expanded={panel === "export"}
        icon={Download}
        label={messages.chrome.export}
        panelTrigger="export"
        tooltipSide="bottom-end"
        onClick={() => onTogglePanel("export")}
      />
      <StackedButton
        captionClass={captionClass}
        expanded={panel === "png"}
        icon={Camera}
        label={messages.chrome.png}
        panelTrigger="png"
        text={messages.chrome.pngShort}
        tooltipSide="bottom-end"
        onClick={() => onTogglePanel("png")}
      />
    </div>
  );
}

export function MobileBottomBar({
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
  const boundsRef = useEditorChromeBounds("bottom");

  return (
    <div
      ref={boundsRef}
      data-editor-chrome-bottom
      role="toolbar"
      aria-label={messages.chrome.toolbar}
      data-editor-chrome-control="true"
      className={cn(
        floating,
        "absolute bottom-4 left-1/2 z-[70] min-h-bar w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap justify-center gap-x-0 gap-y-1 rounded-2xl p-1",
      )}
    >
      <div className="flex max-w-full flex-wrap items-center justify-center">
        <StackedModeButtons above mode={mode} onModeChange={onModeChange} />
      </div>
      <Divider tall />
      <div className="flex max-w-full flex-wrap items-center justify-center">
        <StackedHistoryButtons
          above
          canRedo={canRedo}
          canUndo={canUndo}
          redoShortcut={redoShortcut}
          undoShortcut={undoShortcut}
          onRedo={onRedo}
          onUndo={onUndo}
        />
        <StackedButton
          above
          expanded={panel === "menu"}
          icon={SlidersHorizontal}
          label={messages.chrome.menu}
          panelTrigger="menu"
          onClick={() => onTogglePanel("menu")}
        />
      </div>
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

/** A button in a stacked bar. `above` marks the bar at the bottom of phones. */
function StackedButton({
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
      className={cn(above && "rounded-xl", className)}
    >
      <Icon className="size-icon-lg" aria-hidden="true" />
      <span className={captionClass}>{text}</span>
    </Button>
  );
}

function StackedModeButtons({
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
          above && "rounded-xl",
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

function StackedHistoryButtons({
  above = false,
  canRedo,
  canUndo,
  captionClass,
  redoShortcut,
  undoShortcut,
  onRedo,
  onUndo,
}: Pick<
  ToolbarSharedProps,
  "canRedo" | "canUndo" | "redoShortcut" | "undoShortcut" | "onRedo" | "onUndo"
> & { above?: boolean; captionClass?: string }) {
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

function Chevron({ className }: { className?: string }) {
  return (
    <ChevronDown
      className={cn("size-[13px] text-[var(--faint)]", className)}
      aria-hidden="true"
    />
  );
}

function Divider({ tall = false }: { tall?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "shrink-0 bg-[var(--line)]",
        tall ? "mx-0.5 h-6 w-px" : "mx-[4px] h-6 w-px",
      )}
    />
  );
}

function withShortcut(label: string, shortcut?: string) {
  return shortcut ? `${label} (${shortcut})` : label;
}

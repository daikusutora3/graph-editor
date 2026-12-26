"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "../../i18n/I18nProvider";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/controls";
import { useEditorChromeBounds } from "./editor-chrome-bounds";
import {
  StackedButton,
  StackedHistoryButtons,
  TOP_BAR_HEIGHT,
  toolbarSurface,
  Divider,
} from "./ToolbarButtons";
import {
  type ToolbarSharedProps,
  DesktopToolbar,
  CompactToolbar,
  StackedModeButtons,
} from "./EditorModeToolbar";
import { type ActionRailProps, EditorActionRail } from "./EditorActionRail";

export function DesktopTopRow({
  onOpenStarter,
  wide,
  ...props
}: ToolbarSharedProps &
  ActionRailProps & {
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
      <EditorActionRail
        {...props}
        captionClass={wide ? undefined : "@max-[48rem]/editor:hidden"}
        onOpenStarter={onOpenStarter}
      />
    </div>
  );
}

export function MobileTopRow({ onOpenStarter, ...props }: ActionRailProps) {
  const boundsRef = useEditorChromeBounds("top");
  return (
    <div
      ref={boundsRef}
      data-editor-chrome-top
      className="pointer-events-none absolute inset-x-[12px] top-3 z-[70] flex flex-wrap items-start justify-between gap-x-2 gap-y-3"
    >
      <BrandPill
        mobile
        open={props.panel === "app"}
        wide={false}
        onClick={() => props.onTogglePanel("app")}
      />
      <EditorActionRail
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
    <div
      data-editor-chrome-control="true"
      className={cn(
        toolbarSurface,
        TOP_BAR_HEIGHT,
        // The narrowest phones have no room to spare beside the other buttons.
        "justify-self-start px-1 @max-[21rem]/editor:px-0.5",
      )}
    >
      <Button
        expanded={open}
        aria-label={messages.appMenu.open}
        aria-haspopup="menu"
        data-editor-panel-trigger="app"
        tooltip={messages.appMenu.label}
        className={cn(
          "h-11 min-w-11 text-[var(--text)]",
          mobile ? "gap-1.5! px-1.5!" : "gap-2! px-2!",
        )}
        onClick={onClick}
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
            "size-[13px] text-[var(--muted)] transition-transform @max-[21rem]/editor:hidden",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </Button>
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
        toolbarSurface,
        "absolute bottom-4 left-1/2 z-[70] min-h-bar w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap justify-center gap-x-0 gap-y-1 p-1",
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

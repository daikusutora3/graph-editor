"use client";

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useMemo, useRef, useState } from "react";
import { TooltipLayer } from "@/components/ui/TooltipLayer";
import { useI18n } from "../../i18n/I18nProvider";
import {
  editorLayoutAtom,
  editorModeAtom,
  editorViewAtom,
} from "../../shell/state/editor-atoms";
import type { EditorMode } from "../../core/view/types";
import { graphIsEmptyAtom } from "../../shell/state/graph-atoms";
import { createChromeGraphAtom } from "../../shell/state/chrome-atoms";
import { DeferredFilePanels } from "./DeferredFilePanels";
import { useEditorPanel } from "./editor-chrome-state";
import { CanvasHint, Toast } from "./CanvasHint";
import { EditorPanelShell } from "./EditorPanelShell";
import { DesktopTopRow, MobileBottomBar, MobileTopRow } from "./EditorToolbar";
import { StorageNotice } from "./StorageNotice";
import { EmptyState } from "./EmptyState";
import { useTimedState } from "../hooks/use-timed-state";
import { AppMenuPanel } from "../panels/AppMenuPanel";
import { LayoutsPanel } from "../panels/LayoutsPanel";
import { SettingsPanel } from "../panels/SettingsPanel";
import { shortcutKeys } from "../../i18n/shortcuts";
import { useShortcutPlatform } from "../hooks/shortcut-platform";
import { ShortcutsPanel } from "../panels/ShortcutsPanel";
import { StarterSampleBody } from "../panels/StarterSamplePanel";
import { useThemeMode } from "@/components/ui/use-theme-mode";
import { DeferredTikzDock } from "../tikz/DeferredTikzDock";
import { UnfinishedTikzButton } from "../tikz/UnfinishedTikzButton";
import { useGraphPanelActions } from "./use-graph-panel-actions";

type StarterView = "paste" | "sample";

export function EditorChrome() {
  const { messages } = useI18n();
  const layout = useAtomValue(editorLayoutAtom);
  const mobile = layout === "mobile";
  const wide = layout === "desktop";
  const [editorView, setEditorView] = useAtom(editorViewAtom);
  const tikzOpen = editorView !== "visual";
  const canvasVisible = !mobile || editorView !== "tikz";
  const { close, open, panel, presence, toggle } = useEditorPanel();
  const visiblePanel = presence.value;
  const graphReadAtom = useMemo(
    () => createChromeGraphAtom(visiblePanel),
    [visiblePanel],
  );
  const graph = useAtomValue(graphReadAtom);
  const graphIsEmpty = useAtomValue(graphIsEmptyAtom);
  const mode = useAtomValue(editorModeAtom);
  const setMode = useSetAtom(editorModeAtom);
  const { theme, setTheme } = useThemeMode();
  const shortcutPlatform = useShortcutPlatform();
  const hints = shortcutKeys[shortcutPlatform];

  const [toast, setToast] = useTimedState<string | null>(null, 4000);
  const [starterView, setStarterView] = useState<StarterView>("paste");
  const graphActions = useGraphPanelActions({
    mobile,
    panel,
    graphIsEmpty,
    close,
    undoShortcut: hints?.undo,
    setToast,
  });
  const handleModeChange = useCallback(
    (nextMode: EditorMode) => {
      setMode(nextMode);

      if (nextMode !== "select" || panel === "starter") {
        close();
      }
    },
    [close, panel, setMode],
  );

  const openStarter = useCallback(
    (view: StarterView) => {
      setStarterView(view);
      open("starter");
    },
    [open],
  );

  const tikzTrigger = useRef<"app" | "export" | "starter">("app");
  const editTikz = useCallback(
    (trigger: "app" | "export" | "starter") => {
      tikzTrigger.current = trigger;
      setEditorView("tikz");
      close();
    },
    [close, setEditorView],
  );
  const closeTikz = useCallback(() => {
    setEditorView("visual");
    // As with a closed panel, the focus goes to the button that leads there.
    document
      .querySelector<HTMLElement>(
        `[data-editor-panel-trigger="${tikzTrigger.current}"]`,
      )
      ?.focus({ preventScroll: true });
  }, [setEditorView]);

  const toolbarProps = {
    mode,
    panel,
    platform: shortcutPlatform,
    onModeChange: handleModeChange,
    onTogglePanel: toggle,
  };

  const renderPanel = () => {
    if (!visiblePanel) {
      return null;
    }

    const shellProps = {
      layout,
      onClose: close,
      panel: visiblePanel,
      state: presence.state,
    };

    switch (visiblePanel) {
      case "app":
        return (
          <EditorPanelShell {...shellProps} title={messages.appMenu.label}>
            <AppMenuPanel
              onEditTikz={!tikzOpen ? () => editTikz("app") : undefined}
              onOpenShortcuts={
                mobile && !hints ? undefined : () => open("shortcuts")
              }
            />
          </EditorPanelShell>
        );
      case "layouts":
      case "settings":
      case "menu":
        if (!graph) return null;
        return (
          <EditorPanelShell
            {...shellProps}
            title={messages.chrome[visiblePanel]}
          >
            {visiblePanel !== "settings" ? (
              <LayoutsPanel
                graph={graph}
                pending={graphActions.layoutPending}
                showTitle={visiblePanel === "menu"}
                onApplyLayout={graphActions.applyLayout}
                onToggleOffsetEdges={graphActions.toggleOffsetEdges}
              />
            ) : null}
            {visiblePanel !== "layouts" ? (
              <SettingsPanel
                graph={graph}
                mobile={mobile}
                clearArmed={graphActions.clearArmed}
                onCancelClear={graphActions.cancelClear}
                onClear={graphActions.handleClear}
                onReverseAllEdges={graphActions.reverseAllEdges}
                onUpdateSettings={graphActions.changeSettings}
              />
            ) : null}
          </EditorPanelShell>
        );
      case "export":
      case "png":
        return null;
      case "starter":
        if (starterView === "paste") return null;
        return (
          <EditorPanelShell
            {...shellProps}
            back={{
              label: messages.chrome.starterBackToPaste,
              onClick: () => setStarterView("paste"),
            }}
            scrollOwner="child"
            title={messages.chrome.starterSamplesTitle}
            width={760}
          >
            <StarterSampleBody onSampleApplied={close} />
          </EditorPanelShell>
        );
      case "shortcuts":
        return (
          <EditorPanelShell {...shellProps} title={messages.chrome.shortcuts}>
            <ShortcutsPanel platform={shortcutPlatform} />
          </EditorPanelShell>
        );
    }
  };

  const railProps = {
    panel,
    theme,
    onOpenStarter: () => openStarter("paste"),
    onTogglePanel: toggle,
    onToggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
  };
  return (
    <>
      <TooltipLayer />
      <StorageNotice />
      {graph && graphIsEmpty && mode === "select" && editorView !== "tikz" ? (
        <EmptyState
          mobile={mobile}
          onDraw={() => handleModeChange("node")}
          onOpenPaste={() => openStarter("paste")}
          onOpenSamples={() => openStarter("sample")}
        />
      ) : null}

      {mobile ? (
        <>
          <MobileTopRow {...railProps} />
          {canvasVisible ? <MobileBottomBar {...toolbarProps} /> : null}
        </>
      ) : (
        <DesktopTopRow {...toolbarProps} {...railProps} wide={wide} />
      )}
      {!tikzOpen ? (
        <UnfinishedTikzButton
          mobile={mobile}
          onOpen={() => setEditorView("tikz")}
        />
      ) : (
        <DeferredTikzDock
          mobile={mobile}
          graphTab={mobile && editorView === "tikz-graph"}
          onClose={closeTikz}
          onFileError={setToast}
        />
      )}

      <CanvasHint
        cancelKey={hints ? "Esc" : undefined}
        mobile={mobile}
        visible={!visiblePanel && !toast && canvasVisible}
      />
      <Toast message={toast} mobile={mobile} />

      {renderPanel()}
      <DeferredFilePanels
        onEditTikz={!tikzOpen ? () => editTikz("export") : undefined}
        onOpenTikz={() => editTikz("starter")}
        panel={panel}
        visiblePanel={
          visiblePanel === "export" ||
          visiblePanel === "png" ||
          (visiblePanel === "starter" && starterView === "paste")
            ? visiblePanel
            : null
        }
        layout={layout}
        state={presence.state}
        graph={graph}
        graphIsEmpty={graphIsEmpty}
        theme={theme}
        shortcutPlatform={shortcutPlatform}
        close={close}
        onUseSample={() => setStarterView("sample")}
      />
    </>
  );
}

"use client";

import { integrityCopy } from "../../i18n/integrity-copy";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TooltipLayer } from "@/components/ui/TooltipLayer";
import { useI18n } from "../../i18n/I18nProvider";
import {
  editorLayoutAtom,
  editorModeAtom,
  editorViewAtom,
} from "../../shell/state/editor-atoms";
import type { EditorMode } from "../../shell/state/editor-state";
import {
  graphChangeCountAtom,
  graphIsEmptyAtom,
} from "../../shell/state/graph-atoms";
import {
  canRedoAtom,
  canUndoAtom,
  redoAtom,
  undoAtom,
} from "../../shell/state/history-atoms";
import {
  createChromeGraphAtom,
  inactiveGraphRevisionAtom,
} from "../../shell/state/chrome-atoms";
import { useGraphStarterState } from "../../workflows/starter/graph-starter-state";
import { useEditorPanel } from "./editor-chrome-state";
import { CanvasHint, Toast } from "./CanvasHint";
import { EditorPanelShell } from "./EditorPanelShell";
import { DesktopTopRow, MobileBottomBar, MobileTopRow } from "./EditorToolbar";
import { StorageNotice } from "./StorageNotice";
import { EmptyState } from "./EmptyState";
import { useTimedState } from "../hooks/use-timed-state";
import { AppMenuPanel } from "../panels/AppMenuPanel";
import { ExportPanelBody, ExportPanelFooter } from "../panels/ExportPanel";
import { useGraphIOScreenshot } from "../io/graph-io-screenshot";
import { useGraphExport } from "../io/use-graph-export";
import { LayoutsPanel } from "../panels/LayoutsPanel";
import { PngPanelBody, PngPanelFooter } from "../panels/PngPanel";
import { SettingsPanel } from "../panels/SettingsPanel";
import {
  formatModifierShortcut,
  useShortcutPlatform,
} from "../hooks/shortcut-platform";
import { ShortcutsPanel } from "../panels/ShortcutsPanel";
import {
  StarterPasteBody,
  StarterPasteFooter,
} from "../panels/StarterPastePanel";
import { StarterSampleBody } from "../panels/StarterSamplePanel";
import { useThemeMode } from "@/components/ui/use-theme-mode";
import { TikzDock } from "../tikz/TikzDock";
import { UnfinishedTikzButton } from "../tikz/UnfinishedTikzButton";
import { useGraphPanelActions } from "./use-graph-panel-actions";

type StarterView = "paste" | "sample";

export function EditorChrome() {
  const { messages, locale } = useI18n();
  const integrity = integrityCopy[locale];
  const layout = useAtomValue(editorLayoutAtom);
  const mobile = layout === "mobile";
  const wide = layout === "desktop";
  const [editorView, setEditorView] = useAtom(editorViewAtom);
  const drawing = editorView === "visual";
  // The text beside the canvas takes the canvas's place on phones.
  const canvasVisible = drawing || !mobile;
  const { close, open, panel, presence, toggle } = useEditorPanel();
  const visiblePanel = presence.value;
  const graphReadAtom = useMemo(
    () => createChromeGraphAtom(visiblePanel),
    [visiblePanel],
  );
  const graph = useAtomValue(graphReadAtom);
  const graphRevision = useAtomValue(
    visiblePanel === "png" ? graphChangeCountAtom : inactiveGraphRevisionAtom,
  );
  const graphIsEmpty = useAtomValue(graphIsEmptyAtom);
  const mode = useAtomValue(editorModeAtom);
  const canUndo = useAtomValue(canUndoAtom);
  const canRedo = useAtomValue(canRedoAtom);
  const setMode = useSetAtom(editorModeAtom);
  const undo = useSetAtom(undoAtom);
  const redo = useSetAtom(redoAtom);
  const { theme, setTheme } = useThemeMode();
  const shortcutPlatform = useShortcutPlatform();
  const showShortcutHints = shortcutPlatform !== "touch";
  const undoShortcut = showShortcutHints
    ? formatModifierShortcut(shortcutPlatform, "Z")
    : undefined;
  const redoShortcut = showShortcutHints
    ? formatModifierShortcut(shortcutPlatform, "Z", { shift: true })
    : undefined;

  const [toast, setToast] = useTimedState<string | null>(null, 4000);
  const [starterView, setStarterView] = useState<StarterView>("paste");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const exportVisible = panel === "export" || visiblePanel === "export";
  const exportPanel = useGraphExport(graph, exportVisible);
  const graphActions = useGraphPanelActions({
    mobile,
    panel,
    graphIsEmpty,
    close,
    undoShortcut,
    setToast,
  });
  const screenshot = useGraphIOScreenshot({
    graphRevision,
    isGraphEmpty: graphIsEmpty,
    previewEnabled: panel === "png" || visiblePanel === "png",
    theme,
  });
  const starter = useGraphStarterState({
    open: panel === "starter",
    previewEnabled: visiblePanel === "starter" && starterView === "paste",
    onClose: close,
  });

  useEffect(() => {
    if (panel !== "starter" || starterView !== "paste") {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      // Text kept from last time is selected, so pasting replaces it.
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [panel, starterView]);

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

  const closeTikz = useCallback(() => {
    setEditorView("visual");
    // As with a closed panel, the focus goes to the button that leads there.
    document
      .querySelector<HTMLElement>('[data-editor-panel-trigger="export"]')
      ?.focus({ preventScroll: true });
  }, [setEditorView]);

  const nodeEdgeMeta = graph
    ? `N=${graph.nodes.length} M=${graph.edges.length}`
    : "";
  const toolbarProps = {
    canRedo,
    canUndo,
    mode,
    panel,
    redoShortcut,
    undoShortcut,
    onModeChange: handleModeChange,
    onRedo: redo,
    onTogglePanel: toggle,
    onUndo: undo,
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
              onOpenShortcuts={
                mobile && !showShortcutHints
                  ? undefined
                  : () => open("shortcuts")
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
        return (
          <EditorPanelShell
            {...shellProps}
            meta={nodeEdgeMeta}
            title={messages.chrome.export}
            footer={
              <ExportPanelFooter
                copyState={exportPanel.copyState}
                disabled={!exportPanel.exportText}
                extension={exportPanel.extension}
                onCopy={() => void exportPanel.copyExport()}
                onSaveTxt={exportPanel.saveExportTxt}
              />
            }
          >
            <ExportPanelBody
              pending={exportPanel.pending}
              exportFormat={exportPanel.exportFormat}
              exportText={exportPanel.exportText}
              exportWarning={
                exportPanel.blocked ? integrity.exportBlocked : undefined
              }
              onEditTikz={
                drawing
                  ? () => {
                      setEditorView("tikz");
                      close();
                    }
                  : undefined
              }
              onExportFormatChange={exportPanel.setExportFormat}
            />
          </EditorPanelShell>
        );
      case "png":
        return (
          <EditorPanelShell
            {...shellProps}
            meta={
              screenshot.preview.state === "ready"
                ? `${screenshot.preview.width} × ${screenshot.preview.height} px`
                : undefined
            }
            title={messages.chrome.png}
            footer={
              <PngPanelFooter
                copyState={screenshot.copyState}
                downloadState={screenshot.downloadState}
                isGraphEmpty={graphIsEmpty}
                message={screenshot.copyMessage || screenshot.downloadMessage}
                onCopy={screenshot.copy}
                onDownload={screenshot.download}
              />
            }
          >
            <PngPanelBody
              background={screenshot.effectiveBackground}
              canvasHeightPx={screenshot.canvasHeightPx}
              canvasWidthPx={screenshot.canvasWidthPx}
              longEdgePx={screenshot.longEdgePx}
              mobile={mobile}
              paddingPx={screenshot.paddingPx}
              preview={screenshot.preview}
              scope={screenshot.scope}
              solidBackground={screenshot.solidBackground}
              onBackgroundChange={screenshot.setBackground}
              onCanvasHeightChange={screenshot.setCanvasHeightPx}
              onCanvasWidthChange={screenshot.setCanvasWidthPx}
              onLongEdgeChange={screenshot.setLongEdgePx}
              onPaddingChange={screenshot.setPaddingPx}
              onScopeChange={screenshot.setScope}
            />
          </EditorPanelShell>
        );
      case "starter":
        return starterView === "paste" ? (
          <EditorPanelShell
            {...shellProps}
            tall
            title={messages.chrome.starterTitle}
            width={760}
            footer={
              <StarterPasteFooter
                starter={starter}
                onUseSample={() => setStarterView("sample")}
              />
            }
          >
            <StarterPasteBody starter={starter} textareaRef={textareaRef} />
          </EditorPanelShell>
        ) : (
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
      {graph && graphIsEmpty && mode === "select" && drawing ? (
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
          {drawing ? <MobileBottomBar {...toolbarProps} /> : null}
        </>
      ) : (
        <DesktopTopRow {...toolbarProps} {...railProps} wide={wide} />
      )}
      {drawing ? (
        <UnfinishedTikzButton
          mobile={mobile}
          onOpen={() => setEditorView("tikz")}
        />
      ) : (
        <TikzDock mobile={mobile} onClose={closeTikz} onCopyFailed={setToast} />
      )}

      <CanvasHint
        cancelKey={showShortcutHints ? "Esc" : undefined}
        mobile={mobile}
        visible={!visiblePanel && !toast && canvasVisible}
      />
      <Toast message={toast} mobile={mobile} />

      {renderPanel()}
    </>
  );
}

"use client";
import { integrityCopy } from "../../i18n/integrity-copy";

import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TooltipLayer } from "@/components/ui/TooltipLayer";

import { useGraphCanvasApi } from "../../canvas/GraphCanvasProvider";
import { openPanelCoversGraph } from "../../adapters/browser/editor-chrome-insets";
import {
  copyTextToClipboard,
  downloadBlob,
  formatTimestamp,
} from "../../adapters/browser/file-actions";
import type { GraphSettings } from "../../core/graph/model";
import { useI18n } from "../../i18n/I18nProvider";
import {
  type GraphExportFormat,
  getGraphExportFormat,
} from "../../io/export-graph";
import type { LayoutKind } from "../../layouts/manual-layouts";
import {
  applyManualLayoutAtom,
  layoutPendingAtom,
  clearGraphAtom,
  reverseAllDirectedEdgesAtom,
  updateGraphSettingsAtom,
} from "../../shell/state/editor-actions";
import {
  editorLayoutAtom,
  editorModeAtom,
  editorViewAtom,
} from "../../shell/state/editor-atoms";
import type { EditorMode } from "../../shell/state/editor-state";
import {
  graphAtom,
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
import type { CopyState } from "../io/graph-io-types";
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
  StarterSampleBody,
} from "../panels/StarterPanel";
import { useThemeMode } from "@/components/ui/use-theme-mode";
import { TikzDock } from "../tikz/TikzDock";
import { UnfinishedTikzButton } from "../tikz/UnfinishedTikzButton";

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
  const store = useStore();
  const graphIsEmpty = useAtomValue(graphIsEmptyAtom);
  const mode = useAtomValue(editorModeAtom);
  const canUndo = useAtomValue(canUndoAtom);
  const canRedo = useAtomValue(canRedoAtom);
  const setMode = useSetAtom(editorModeAtom);
  const undo = useSetAtom(undoAtom);
  const redo = useSetAtom(redoAtom);
  const applyManualLayout = useSetAtom(applyManualLayoutAtom);
  const layoutPending = useAtomValue(layoutPendingAtom);
  const updateGraphSettings = useSetAtom(updateGraphSettingsAtom);
  const reverseAllDirectedEdges = useSetAtom(reverseAllDirectedEdgesAtom);
  const clearGraph = useSetAtom(clearGraphAtom);
  const { requestFit } = useGraphCanvasApi();
  const { theme, setTheme } = useThemeMode();
  const shortcutPlatform = useShortcutPlatform();
  const showShortcutHints = shortcutPlatform !== "touch";
  const undoShortcut = showShortcutHints
    ? formatModifierShortcut(shortcutPlatform, "Z")
    : undefined;
  const redoShortcut = showShortcutHints
    ? formatModifierShortcut(shortcutPlatform, "Z", { shift: true })
    : undefined;

  const [exportFormat, setExportFormat] =
    useState<GraphExportFormat>("edge-list");
  const [copyFeedback, setCopyFeedback] = useState<{
    text: string;
    format: GraphExportFormat;
    value: CopyState;
  } | null>(null);
  const copyAttemptRef = useRef(0);
  const [clearArmed, setClearArmed] = useState(false);
  const [toast, setToast] = useTimedState<string | null>(null, 4000);
  const [starterView, setStarterView] = useState<StarterView>("paste");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const exportVisible = panel === "export" || visiblePanel === "export";
  const exportResult = useGraphExport(graph, exportFormat, exportVisible);
  const exportText = exportResult.text;
  const copyState =
    copyFeedback?.text === exportText && copyFeedback.format === exportFormat
      ? copyFeedback.value
      : "idle";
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

  useEffect(() => {
    if (panel !== "settings" && panel !== "menu") {
      setClearArmed(false);
    }
  }, [panel, setClearArmed]);

  useEffect(() => {
    copyAttemptRef.current += 1;
    setCopyFeedback(null);
  }, [exportFormat, exportVisible, graph]);

  useEffect(
    () => () => {
      copyAttemptRef.current += 1;
    },
    [],
  );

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

  const applyLayout = useCallback(
    async (kind: LayoutKind) => {
      const result = await applyManualLayout(kind);
      if (result.status === "rejected") return;
      if ("overlap" in result && result.overlap.remainingPairs)
        setToast(integrity.unresolved(result.overlap.remainingPairs));
      if (kind !== "spread") requestFit(result.graph);

      // The panel stays open for trying other layouts only while the result
      // can be seen beside it.
      if (mobile || openPanelCoversGraph()) {
        close();
      }
    },
    [applyManualLayout, close, requestFit, mobile, integrity, setToast],
  );

  /** A change made in a panel must not stay hidden under that panel. */
  const showChange = useCallback(() => {
    if (!mobile) requestFit(store.get(graphAtom), "uncovered");
  }, [mobile, requestFit, store]);

  const changeSettings = useCallback(
    (patch: Partial<GraphSettings>) => {
      updateGraphSettings(patch);
      // The grid does not show until a vertex is moved.
      if (!("snapToGrid" in patch)) showChange();
    },
    [showChange, updateGraphSettings],
  );

  const reverseAllEdges = useCallback(() => {
    reverseAllDirectedEdges();
    showChange();
  }, [reverseAllDirectedEdges, showChange]);

  const toggleOffsetEdges = useCallback(
    () =>
      changeSettings({
        autoEdgeRouting: !store.get(graphAtom).settings.autoEdgeRouting,
      }),
    [changeSettings, store],
  );

  const handleClear = useCallback(() => {
    if (graphIsEmpty) {
      setClearArmed(false);
      return;
    }

    if (!clearArmed) {
      setClearArmed(true);
      return;
    }

    clearGraph();
    setClearArmed(false);
    close();
    setToast(messages.chrome.clearedToast(undoShortcut));
  }, [
    clearArmed,
    clearGraph,
    close,
    graphIsEmpty,
    messages.chrome,
    setClearArmed,
    setToast,
    undoShortcut,
  ]);

  const closeTikz = useCallback(() => {
    setEditorView("visual");
    // As with a closed panel, the focus goes to the button that leads there.
    document
      .querySelector<HTMLElement>('[data-editor-panel-trigger="export"]')
      ?.focus({ preventScroll: true });
  }, [setEditorView]);

  const copyExport = useCallback(async () => {
    if (!exportText) return;
    const attempt = ++copyAttemptRef.current;
    setCopyFeedback(null);
    const copied = await copyTextToClipboard(exportText);
    if (attempt !== copyAttemptRef.current) return;
    setCopyFeedback({
      text: exportText,
      format: exportFormat,
      value: copied ? "copied" : "blocked",
    });
  }, [exportFormat, exportText]);

  const saveExportTxt = useCallback(() => {
    if (!exportText) return;
    const { extension, mimeType } = getGraphExportFormat(exportFormat);

    downloadBlob(
      new Blob([exportText], { type: mimeType }),
      `graph-editor-${formatTimestamp(new Date())}.${extension}`,
    );
  }, [exportFormat, exportText]);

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
        if (!graph) return null;
        return (
          <EditorPanelShell {...shellProps} title={messages.chrome.layouts}>
            <LayoutsPanel
              graph={graph}
              pending={layoutPending}
              onApplyLayout={applyLayout}
              onToggleOffsetEdges={toggleOffsetEdges}
            />
          </EditorPanelShell>
        );
      case "settings":
        if (!graph) return null;
        return (
          <EditorPanelShell {...shellProps} title={messages.chrome.settings}>
            <SettingsPanel
              clearArmed={clearArmed}
              graph={graph}
              mobile={mobile}
              onCancelClear={() => setClearArmed(false)}
              onClear={handleClear}
              onReverseAllEdges={reverseAllEdges}
              onUpdateSettings={changeSettings}
            />
          </EditorPanelShell>
        );
      case "menu":
        if (!graph) return null;
        return (
          <EditorPanelShell {...shellProps} title={messages.chrome.menu}>
            <LayoutsPanel
              graph={graph}
              pending={layoutPending}
              showTitle
              onApplyLayout={applyLayout}
              onToggleOffsetEdges={toggleOffsetEdges}
            />
            <SettingsPanel
              clearArmed={clearArmed}
              graph={graph}
              mobile={mobile}
              onCancelClear={() => setClearArmed(false)}
              onClear={handleClear}
              onReverseAllEdges={reverseAllEdges}
              onUpdateSettings={changeSettings}
            />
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
                copyState={copyState}
                disabled={!exportText}
                extension={getGraphExportFormat(exportFormat).extension}
                onCopy={() => void copyExport()}
                onSaveTxt={saveExportTxt}
              />
            }
          >
            <ExportPanelBody
              pending={exportResult.pending}
              exportFormat={exportFormat}
              exportText={exportText}
              exportWarning={
                exportResult.blocked ? integrity.exportBlocked : undefined
              }
              onEditTikz={
                drawing
                  ? () => {
                      setEditorView("tikz");
                      close();
                    }
                  : undefined
              }
              onExportFormatChange={(format) => {
                setExportFormat(format);
              }}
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
          <MobileTopRow
            panel={panel}
            theme={theme}
            onOpenStarter={() => openStarter("paste")}
            onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
            onTogglePanel={toggle}
          />
          {drawing ? <MobileBottomBar {...toolbarProps} /> : null}
        </>
      ) : (
        <DesktopTopRow
          {...toolbarProps}
          theme={theme}
          wide={wide}
          onOpenStarter={() => openStarter("paste")}
          onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
        />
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

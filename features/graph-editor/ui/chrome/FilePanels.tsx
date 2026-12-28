"use client";

import { useAtomValue } from "jotai";
import { SquarePen } from "lucide-react";
import { Button, Kbd } from "@/components/ui/controls";
import { useEffect, useRef } from "react";
import type { ThemeMode } from "@/lib/theme";
import type { GraphModel } from "../../core/graph/model";
import type { EditorLayout, EditorPanel } from "../../core/view/types";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import { tikzCopy } from "../../i18n/tikz-copy";
import type { ShortcutPlatform } from "../../i18n/shortcuts";
import { graphChangeCountAtom } from "../../shell/state/graph-atoms";
import { editorViewAtom } from "../../shell/state/editor-atoms";
import { inactiveGraphRevisionAtom } from "../../shell/state/chrome-atoms";
import { useGraphStarterState } from "../../workflows/starter/graph-starter-state";
import { EditorPanelShell } from "./EditorPanelShell";
import { ExportPanelBody, ExportPanelFooter } from "../panels/ExportPanel";
import { tikzEntryProps } from "../panels/tikz-entry";
import { useGraphIOScreenshot } from "../io/graph-io-screenshot";
import { useGraphExport } from "../io/use-graph-export";
import { PngPanelBody, PngPanelFooter } from "../panels/PngPanel";
import {
  StarterPasteBody,
  StarterPasteFooter,
} from "../panels/StarterPastePanel";

export type FilePanelProps = {
  panel: EditorPanel | null;
  visiblePanel: "starter" | "export" | "png" | null;
  layout: EditorLayout;
  state: "open" | "closing";
  graph: GraphModel | null;
  graphIsEmpty: boolean;
  theme: ThemeMode;
  shortcutPlatform: ShortcutPlatform;
  close: () => void;
  onEditTikz?: () => void;
  onOpenTikz: () => void;
  onUseSample: () => void;
};

export function FilePanels({
  panel,
  visiblePanel,
  layout,
  state,
  graph,
  graphIsEmpty,
  theme,
  shortcutPlatform,
  close,
  onEditTikz,
  onOpenTikz,
  onUseSample,
}: FilePanelProps) {
  const { messages, locale } = useI18n();
  const integrity = integrityCopy[locale];
  const mobile = layout === "mobile";
  const view = useAtomValue(editorViewAtom);
  const graphRevision = useAtomValue(
    visiblePanel === "png" ? graphChangeCountAtom : inactiveGraphRevisionAtom,
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const exportVisible = panel === "export" || visiblePanel === "export";
  const exportPanel = useGraphExport(graph, exportVisible, view !== "visual");
  const tikz = tikzCopy[locale];
  const document = exportPanel.output?.document;
  const draft = exportPanel.excludesDraft;
  const screenshot = useGraphIOScreenshot({
    graphRevision,
    isGraphEmpty: graphIsEmpty,
    previewEnabled: panel === "png" || visiblePanel === "png",
    theme,
  });
  const starter = useGraphStarterState({
    open: panel === "starter",
    previewEnabled: visiblePanel === "starter",
    onClose: close,
    onOpenTikz,
  });

  useEffect(() => {
    if (panel !== "starter" || visiblePanel !== "starter") {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      // Text kept from last time is selected, so pasting replaces it.
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [panel, visiblePanel]);

  const nodeEdgeMeta = graph
    ? `N=${graph.nodes.length} M=${graph.edges.length}`
    : "";

  if (!visiblePanel) return null;
  const shellProps = { layout, onClose: close, panel: visiblePanel, state };
  switch (visiblePanel) {
    case "export":
      return (
        <EditorPanelShell
          {...shellProps}
          meta={nodeEdgeMeta}
          title={messages.chrome.export}
          headerActions={
            onEditTikz ? (
              <Button
                size="sm"
                variant="secondary"
                active
                aria-label={tikz.edit}
                {...tikzEntryProps(onEditTikz)}
              >
                <SquarePen className="size-3.5 shrink-0" aria-hidden="true" />
                {tikz.edit}
                {!mobile ? <Kbd>T</Kbd> : null}
              </Button>
            ) : undefined
          }
          footer={
            <ExportPanelFooter
              copyState={exportPanel.copyState}
              disabled={!exportPanel.exportText}
              extension={exportPanel.extension}
              saveLabel={
                draft
                  ? tikz.saveApplied
                  : document
                    ? tikz.saveDocument
                    : undefined
              }
              copyLabel={
                draft
                  ? tikz.copyApplied
                  : exportPanel.exportFormat === "tikz"
                    ? tikz.copy
                    : undefined
              }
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
              exportPanel.blocked
                ? integrity.exportBlocked
                : exportPanel.excludesDraft
                  ? tikzCopy[locale].exportDrawing
                  : undefined
            }
            output={exportPanel.output}
            hidePreview={
              view === "tikz" &&
              !draft &&
              !!exportPanel.output &&
              exportPanel.copyState !== "blocked"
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
      return (
        <EditorPanelShell
          {...shellProps}
          tall
          title={messages.chrome.starterTitle}
          width={760}
          footer={
            <StarterPasteFooter
              platform={shortcutPlatform}
              starter={starter}
              onUseSample={onUseSample}
            />
          }
        >
          <StarterPasteBody starter={starter} textareaRef={textareaRef} />
        </EditorPanelShell>
      );
  }
}

"use client";

import { useAtomValue, useStore } from "jotai";
import { useEffect, useState } from "react";
import { openPanelCoversGraph } from "../../adapters/browser/editor-chrome-insets";
import { useGraphCanvasApi } from "../../canvas/GraphCanvasProvider";
import type { GraphSettings } from "../../core/graph/model";
import type { EditorLayout } from "../../core/view/types";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import type { LayoutKind } from "../../layouts/manual-layouts";
import {
  clearGraphAtom,
  reverseAllDirectedEdgesAtom,
  updateGraphSettingsAtom,
} from "../../shell/state/editor-actions";
import { graphAtom, graphIsEmptyAtom } from "../../shell/state/graph-atoms";
import {
  applyManualLayoutAtom,
  layoutPendingAtom,
} from "../../shell/state/layout-actions";
import { LayoutsPanel } from "../panels/LayoutsPanel";
import { SettingsPanel } from "../panels/SettingsPanel";
import { EditorPanelShell } from "./EditorPanelShell";

type GraphPanelProps = {
  layout: EditorLayout;
  panel: "layouts" | "menu" | "settings";
  state: "open" | "closing";
  onClose: () => void;
  undoShortcut?: string;
  setToast: (message: string) => void;
};

export function GraphPanels({
  layout,
  panel,
  state,
  onClose,
  undoShortcut,
  setToast,
}: GraphPanelProps) {
  const { messages, locale } = useI18n();
  const store = useStore();
  const graph = useAtomValue(graphAtom);
  const layoutPending = useAtomValue(layoutPendingAtom);
  const { requestFit } = useGraphCanvasApi();
  const mobile = layout === "mobile";
  const [clearArmed, setClearArmed] = useState(false);
  useEffect(() => {
    if (state === "closing" || panel === "layouts") setClearArmed(false);
  }, [panel, state]);

  async function applyLayout(kind: LayoutKind) {
    const result = await store.set(applyManualLayoutAtom, kind);
    if (result.status === "rejected") return;
    if ("overlap" in result && result.overlap.remainingPairs)
      setToast(integrityCopy[locale].unresolved(result.overlap.remainingPairs));
    if (kind !== "spread") requestFit(result.graph);

    // Keep the panel open to try other layouts if the result is visible beside it.
    if (mobile || openPanelCoversGraph()) onClose();
  }

  function showChange() {
    if (!mobile) requestFit(store.get(graphAtom), "uncovered");
  }

  function changeSettings(patch: Partial<GraphSettings>) {
    store.set(updateGraphSettingsAtom, patch);
    // The grid does not show until a vertex is moved.
    if (!("snapToGrid" in patch)) showChange();
  }

  function handleClear() {
    if (store.get(graphIsEmptyAtom)) return setClearArmed(false);
    if (!clearArmed) return setClearArmed(true);

    store.set(clearGraphAtom);
    setClearArmed(false);
    onClose();
    setToast(messages.chrome.clearedToast(undoShortcut));
  }

  return (
    <EditorPanelShell
      panel={panel}
      layout={layout}
      state={state}
      onClose={onClose}
      title={messages.chrome[panel]}
    >
      {panel !== "settings" ? (
        <LayoutsPanel
          graph={graph}
          pending={layoutPending}
          showTitle={panel === "menu"}
          onApplyLayout={applyLayout}
          onToggleOffsetEdges={() =>
            changeSettings({
              autoEdgeRouting: !store.get(graphAtom).settings.autoEdgeRouting,
            })
          }
        />
      ) : null}
      {panel !== "layouts" ? (
        <SettingsPanel
          graph={graph}
          mobile={mobile}
          clearArmed={clearArmed}
          onCancelClear={() => setClearArmed(false)}
          onClear={handleClear}
          onReverseAllEdges={() => {
            store.set(reverseAllDirectedEdgesAtom);
            showChange();
          }}
          onUpdateSettings={changeSettings}
        />
      ) : null}
    </EditorPanelShell>
  );
}

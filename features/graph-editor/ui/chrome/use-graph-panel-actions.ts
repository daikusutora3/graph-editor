"use client";

import { integrityCopy } from "../../i18n/integrity-copy";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useGraphCanvasApi } from "../../canvas/GraphCanvasProvider";
import { openPanelCoversGraph } from "../../adapters/browser/editor-chrome-insets";
import type { GraphSettings } from "../../core/graph/model";
import { useI18n } from "../../i18n/I18nProvider";
import type { LayoutKind } from "../../layouts/manual-layouts";
import {
  applyManualLayoutAtom,
  layoutPendingAtom,
  clearGraphAtom,
  reverseAllDirectedEdgesAtom,
  updateGraphSettingsAtom,
} from "../../shell/state/editor-actions";
import { graphAtom } from "../../shell/state/graph-atoms";
import type { EditorPanel } from "../../shell/state/editor-layout";

export function useGraphPanelActions({
  mobile,
  panel,
  graphIsEmpty,
  close,
  undoShortcut,
  setToast,
}: {
  mobile: boolean;
  panel: EditorPanel | null;
  graphIsEmpty: boolean;
  close: () => void;
  undoShortcut?: string;
  setToast: (message: string) => void;
}) {
  const { messages, locale } = useI18n();
  const integrity = integrityCopy[locale];
  const store = useStore();
  const applyManualLayout = useSetAtom(applyManualLayoutAtom);
  const layoutPending = useAtomValue(layoutPendingAtom);
  const updateGraphSettings = useSetAtom(updateGraphSettingsAtom);
  const reverseAllDirectedEdges = useSetAtom(reverseAllDirectedEdgesAtom);
  const clearGraph = useSetAtom(clearGraphAtom);
  const { requestFit } = useGraphCanvasApi();
  const [clearArmed, setClearArmed] = useState(false);
  useEffect(() => {
    if (panel !== "settings" && panel !== "menu") {
      setClearArmed(false);
    }
  }, [panel, setClearArmed]);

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

  return {
    layoutPending,
    applyLayout,
    toggleOffsetEdges,
    changeSettings,
    reverseAllEdges,
    handleClear,
    clearArmed,
    cancelClear: () => setClearArmed(false),
  };
}

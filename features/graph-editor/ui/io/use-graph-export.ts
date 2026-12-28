"use client";

import { runTaskSlice } from "../../compute/run-in-slices";
import { useAtomValue, atom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  copyTextToClipboard,
  downloadGraphText,
} from "../../adapters/browser/file-actions";
import {
  type GraphExportFormat,
  getGraphExportFormat,
  createGraphExportTask,
  exportGraph,
} from "../../io/export-graph";
import type { CopyState } from "./graph-io-types";
import { generatedTikzOutput, tikzOutput } from "../../io/tikz/tikz-output";
import type { GraphModel } from "../../core/graph/model";
import {
  tikzHasTextAtom,
  tikzLoadFailedAtom,
  tikzSessionAtom,
  type TikzSession,
} from "../../shell/state/tikz-atoms";
import { useTikzSync } from "../../workflows/tikz/use-tikz-session";

const emptyResult = { text: "", blocked: false, pending: false };
const noTextAtom = atom(false);
const noSessionAtom = atom<TikzSession | null>(null);

function useGraphExportResult(
  graph: GraphModel | null,
  format: GraphExportFormat,
  enabled: boolean,
) {
  const [completed, setCompleted] = useState<{
    graph: GraphModel;
    text: string;
    blocked: boolean;
  } | null>(null);
  const isTikz = enabled && format === "tikz" && graph !== null;
  // Once the graph has been opened as TikZ, that text is the one to export.
  const hasText = useAtomValue(isTikz ? tikzHasTextAtom : noTextAtom);
  const loadFailed = useAtomValue(hasText ? tikzLoadFailedAtom : noTextAtom);
  const session = useAtomValue(isTikz ? tikzSessionAtom : noSessionAtom);
  useTikzSync(hasText);
  const result = useMemo(() => {
    if (!enabled || !graph) return emptyResult;
    if (loadFailed) return { text: "", blocked: true, pending: false };
    if (hasText)
      return session?.graph === graph
        ? {
            text: session.document.picture.text,
            blocked: false,
            pending: false,
          }
        : { text: "", blocked: false, pending: true };
    if (isTikz) {
      return completed?.graph === graph
        ? { text: completed.text, blocked: completed.blocked, pending: false }
        : { text: "", blocked: false, pending: true };
    }
    try {
      return {
        text: exportGraph(graph, format),
        blocked: false,
        pending: false,
      };
    } catch {
      return { text: "", blocked: true, pending: false };
    }
  }, [completed, enabled, format, graph, hasText, isTikz, loadFailed, session]);

  useEffect(() => {
    if (!isTikz || hasText || completed?.graph === graph) return;
    const task = createGraphExportTask(graph, format);
    let frame = 0;
    let active = true;
    const advance = () => {
      if (!active) return;
      try {
        const step = runTaskSlice(task);
        if (step.done) {
          setCompleted({ graph, text: step.value, blocked: false });
        } else {
          frame = requestAnimationFrame(advance);
        }
      } catch {
        setCompleted({ graph, text: "", blocked: true });
      }
    };
    frame = requestAnimationFrame(advance);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [completed, format, graph, hasText, isTikz]);
  return {
    ...result,
    picture: session?.graph === graph ? session.document.picture : undefined,
    excludesDraft: Boolean(
      session?.draft && session.graph === graph && result.text,
    ),
  };
}

export function useGraphExport(
  graph: GraphModel | null,
  exportVisible: boolean,
  editingTikz = false,
) {
  const [lastFormat, setLastFormat] = useState<GraphExportFormat>("edge-list");
  const [chosen, setChosen] = useState<GraphExportFormat | null>(null);
  const exportFormat = chosen ?? (editingTikz ? "tikz" : lastFormat);
  const setExportFormat = (format: GraphExportFormat) => {
    setLastFormat(format);
    setChosen(format);
  };
  useEffect(() => {
    if (!exportVisible) setChosen(null);
  }, [exportVisible]);
  const [copyFeedback, setCopyFeedback] = useState<{
    text: string;
    format: GraphExportFormat;
    value: CopyState;
  } | null>(null);
  const copyAttemptRef = useRef(0);
  const exportResult = useGraphExportResult(graph, exportFormat, exportVisible);
  const fileText = exportResult.text;
  const picture = exportResult.picture;
  const output = useMemo(() => {
    if (exportFormat !== "tikz" || !fileText) return null;
    return picture ? tikzOutput(picture) : generatedTikzOutput(fileText);
  }, [exportFormat, fileText, picture]);
  const exportText = output?.figure ?? fileText;
  const copyState: CopyState =
    copyFeedback?.text === exportText && copyFeedback.format === exportFormat
      ? copyFeedback.value
      : "idle";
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
    if (!fileText) return;
    downloadGraphText(fileText, exportFormat);
  }, [exportFormat, fileText]);

  return {
    exportFormat,
    setExportFormat,
    exportText,
    output,
    copyState,
    copyExport,
    saveExportTxt,
    pending: exportResult.pending,
    excludesDraft: exportResult.excludesDraft,
    blocked: exportResult.blocked,
    extension: getGraphExportFormat(exportFormat).extension,
  };
}

"use client";

import { atom, useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import type { GraphModel } from "../../core/graph/model";
import {
  createGraphExportTask,
  exportGraph,
  type GraphExportFormat,
} from "../../io/export-graph";
import {
  tikzHasTextAtom,
  tikzSessionAtom,
  type TikzSession,
} from "../../shell/state/tikz-atoms";
import { useTikzSync } from "../../workflows/tikz/use-tikz-session";

const emptyResult = { text: "", blocked: false, pending: false };
const noTextAtom = atom(false);
const noSessionAtom = atom<TikzSession | null>(null);

export function useGraphExport(
  graph: GraphModel | null,
  format: GraphExportFormat,
  enabled: boolean,
) {
  const [completed, setCompleted] = useState<{
    graph: GraphModel;
    text: string;
    blocked: boolean;
  } | null>(null);
  const isTikz =
    enabled && format === "tikz" && graph !== null && graph.nodes.length > 0;
  // Once the graph has been opened as TikZ, that text is the one to export.
  const hasText = useAtomValue(isTikz ? tikzHasTextAtom : noTextAtom);
  const session = useAtomValue(isTikz ? tikzSessionAtom : noSessionAtom);
  useTikzSync(hasText);
  const result = useMemo(() => {
    if (!enabled || !graph) return emptyResult;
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
  }, [completed, enabled, format, graph, hasText, isTikz, session]);

  useEffect(() => {
    if (!isTikz || hasText || completed?.graph === graph) return;
    const task = createGraphExportTask(graph, format);
    let frame = 0;
    let active = true;
    const advance = () => {
      if (!active) return;
      try {
        const deadline = performance.now() + 4;
        let step = task.next();
        while (!step.done && performance.now() < deadline) step = task.next();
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
  return result;
}

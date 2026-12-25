"use client";

import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { editorModeAtom } from "../../shell/state/editor-atoms";
import {
  edgeDraftSourceLabelAtom,
  hasSelectionAtom,
} from "../../shell/state/chrome-atoms";
import {
  graphHasEdgesAtom,
  graphHasNodesAtom,
} from "../../shell/state/graph-atoms";
const HINT_STORAGE_PREFIX = "graph-editor-hint-learned:";
const HINT_IDLE_MS = 2500;

type HintId =
  "place-node" | "connect" | "edge-start" | "edge-target" | "select";

export function CanvasHint({
  cancelKey,
  mobile,
  visible,
}: {
  /** Named in hints only where a keyboard is expected. */
  cancelKey?: string;
  mobile: boolean;
  visible: boolean;
}) {
  const { messages } = useI18n();
  const mode = useAtomValue(editorModeAtom);
  const hasNodes = useAtomValue(graphHasNodesAtom);
  const hasEdges = useAtomValue(graphHasEdgesAtom);
  const hasSelection = useAtomValue(hasSelectionAtom);
  const sourceLabel = useAtomValue(edgeDraftSourceLabelAtom);
  const hasSource = sourceLabel !== null;

  const showPlaceNode = useStuckHint({
    id: "place-node",
    active: visible && mode === "node" && !hasNodes,
    done: hasNodes,
  });
  const showConnect = useStuckHint({
    id: "connect",
    active: visible && mode === "node" && hasNodes && !hasEdges,
    done: hasEdges,
  });
  const showEdgeStart = useStuckHint({
    id: "edge-start",
    active: visible && mode === "edge" && hasNodes && !hasSource,
    done: hasSource || hasEdges,
  });
  const showEdgeTarget = useStuckHint({
    id: "edge-target",
    active: visible && mode === "edge" && hasSource,
    done: hasEdges,
  });
  const showSelect = useStuckHint({
    id: "select",
    active: visible && mode === "select" && hasNodes && !hasSelection,
    done: hasSelection,
  });
  const idle = useIdle(
    HINT_IDLE_MS,
    visible && (showConnect || showEdgeStart || showEdgeTarget || showSelect),
  );

  // On a blank canvas there is no work to interrupt, so the next step shows at
  // once. Nothing can be connected there, so that one shows every time.
  const needsNodes = mode === "edge" && !hasNodes;

  if (!visible || !(idle || showPlaceNode || needsNodes)) {
    return null;
  }

  const text = needsNodes
    ? messages.chrome.edgeHintEmpty
    : showPlaceNode
      ? messages.chrome.nodeHintEmpty
      : showConnect
        ? messages.chrome.nodeHintConnect
        : showEdgeStart
          ? messages.chrome.edgeHintStart
          : showEdgeTarget && sourceLabel !== null
            ? messages.chrome.edgeHintTarget(sourceLabel, cancelKey)
            : showSelect
              ? messages.chrome.selectHint
              : null;

  if (!text) {
    return null;
  }

  return (
    <HintPill
      position={
        mobile
          ? "top-[calc(var(--ge-top-chrome-bottom,64px)+var(--ge-unfinished-tikz-height)+8px)]"
          : "top-[calc(var(--ge-top-chrome-bottom,68px)+var(--ge-unfinished-tikz-height)+16px)]"
      }
      text={text}
    />
  );
}

function useIdle(delayMs: number, enabled: boolean) {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    setIdle(false);
    if (!enabled) return;

    let lastActivity = performance.now();
    let timeoutId: number | null = null;
    const checkIdle = () => {
      const remaining = lastActivity + delayMs - performance.now();
      if (remaining > 0) {
        timeoutId = window.setTimeout(checkIdle, remaining);
      } else {
        timeoutId = null;
        setIdle(true);
      }
    };
    const reset = () => {
      setIdle(false);
      lastActivity = performance.now();

      timeoutId ??= window.setTimeout(checkIdle, delayMs);
    };
    timeoutId = window.setTimeout(checkIdle, delayMs);
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

    for (const event of events) {
      window.addEventListener(event, reset, { passive: true });
    }

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      for (const event of events) {
        window.removeEventListener(event, reset);
      }
    };
  }, [delayMs, enabled]);

  return enabled && idle;
}

function useStuckHint({
  id,
  active,
  done,
}: {
  id: HintId;
  active: boolean;
  done: boolean;
}) {
  const storageKey = `${HINT_STORAGE_PREFIX}${id}`;
  const [learned, setLearned] = useState(true);
  const armedRef = useRef(false);

  useEffect(() => {
    try {
      setLearned(window.localStorage.getItem(storageKey) === "1");
    } catch {
      setLearned(false);
    }
  }, [storageKey]);

  useEffect(() => {
    if (active) {
      armedRef.current = true;
      return;
    }

    if (done && armedRef.current && !learned) {
      setLearned(true);
      try {
        window.localStorage.setItem(storageKey, "1");
      } catch {}
    }
  }, [active, done, learned, storageKey]);

  return active && !learned;
}

export function Toast({
  message,
  mobile,
}: {
  message: string | null;
  mobile: boolean;
}) {
  if (!message) {
    return null;
  }

  return (
    <HintPill
      key={message}
      position={
        mobile
          ? "top-[calc(var(--ge-top-chrome-bottom,64px)+var(--ge-unfinished-tikz-height)+16px)]"
          : "bottom-[76px]"
      }
      text={message}
      tone="toast"
    />
  );
}

function HintPill({
  position,
  text,
  tone = "hint",
}: {
  position: string;
  text: string;
  tone?: "hint" | "toast";
}) {
  return (
    <div
      data-editor-toast={tone === "toast" ? true : undefined}
      className={cn(
        "pointer-events-none absolute right-3 left-[calc(var(--ge-canvas-left)+0.75rem)] flex justify-center",
        // A message about the TikZ text has to show above it on phones.
        tone === "toast" ? "z-[75]" : "z-[60]",
        position,
      )}
    >
      <span
        role="status"
        aria-live="polite"
        className={cn(
          "ge-pop max-w-full rounded-2xl px-3 text-center text-xs leading-relaxed font-medium text-balance",
          tone === "hint"
            ? "bg-[var(--inverse)] py-1.5 text-[var(--inverse-text)]"
            : "ge-panel py-2 text-[var(--text)]",
        )}
      >
        {text}
      </span>
    </div>
  );
}

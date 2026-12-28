"use client";

import { useAtom, useSetAtom } from "jotai";
import { useCallback, useLayoutEffect, type RefObject } from "react";

import {
  editorLayoutAtom,
  editorPanelAtom,
  editorViewAtom,
} from "../../shell/state/editor-atoms";
import {
  resolveEditorLayout,
  toggleEditorPanel,
} from "../../shell/state/editor-layout";
import type { EditorPanel } from "../../core/view/types";
import { usePresence } from "../hooks/use-panel-presence";

export function useEditorLayoutObserver(ref: RefObject<HTMLElement | null>) {
  const setLayout = useSetAtom(editorLayoutAtom);
  const setView = useSetAtom(editorViewAtom);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element) {
      return;
    }

    const update = () => {
      const layout = resolveEditorLayout(element.getBoundingClientRect().width);
      setLayout(layout);
      // Both phone tabs become the same side-by-side view after rotation.
      if (layout !== "mobile")
        setView((view) => (view === "tikz-graph" ? "tikz" : view));
    };

    update();

    const observer = new ResizeObserver(update);
    observer.observe(element);

    return () => observer.disconnect();
  }, [ref, setLayout, setView]);
}

export function useEditorPanel() {
  const [panel, setPanel] = useAtom(editorPanelAtom);
  const presence = usePresence(panel);
  const toggle = useCallback(
    (next: EditorPanel) => {
      setPanel((current) => toggleEditorPanel(current, next));
    },
    [setPanel],
  );
  const open = useCallback(
    (next: EditorPanel) => {
      setPanel(next);
    },
    [setPanel],
  );
  const close = useCallback(() => {
    setPanel(null);
  }, [setPanel]);

  return { close, open, panel, presence, toggle };
}

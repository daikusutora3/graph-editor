"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef, useState } from "react";

import { trackCanvasPointers } from "../../adapters/browser/pointer-release";
import {
  readStoredTikz,
  writeStoredTikz,
} from "../../adapters/browser/stored-tikz";
import {
  useGraphCanvasApi,
  useRoutedGraph,
} from "../../canvas/GraphCanvasProvider";
import { editorViewAtom } from "../../shell/state/editor-atoms";
import {
  applyTikzDraftAtom,
  syncTikzAtom,
  tikzDueTextAtom,
  tikzHasWaitingTextAtom,
  tikzIsMissingAtom,
  tikzLoadFailedAtom,
  tikzRetryAtom,
  tikzSessionAtom,
  toStoredTikz,
} from "../../shell/state/tikz-atoms";

const APPLY_DELAY_MS = 300;
const SAVE_DELAY_MS = 500;

/** Keeps the text in line with the canvas for as long as something needs it. */
export function useTikzSync(enabled: boolean) {
  const routed = useRoutedGraph(enabled);
  // Opening a text needs a new session, while the graph is still the same one.
  const isMissing = useAtomValue(tikzIsMissingAtom);
  const retry = useAtomValue(tikzRetryAtom);
  const sync = useSetAtom(syncTikzAtom);

  useEffect(() => {
    if (!routed) return;
    const controller = new AbortController();
    void sync(routed, controller.signal);
    return () => controller.abort();
  }, [isMissing, retry, routed, sync]);
}

/** Carries drawing over into the TikZ text and typed text over into the graph. */
export function useTikzSession() {
  const isOpen = useAtomValue(editorViewAtom) !== "visual";
  const session = useAtomValue(tikzSessionAtom);
  const dueText = useAtomValue(tikzDueTextAtom);
  const hasWaitingText = useAtomValue(tikzHasWaitingTextAtom);
  const loadFailed = useAtomValue(tikzLoadFailedAtom);
  const retry = useSetAtom(tikzRetryAtom);
  const [hasStoredDraft] = useState(() => readStoredTikz()?.draft != null);
  const apply = useSetAtom(applyTikzDraftAtom);
  const { adoptRoutes, isGraphInView, requestFit, routeGraph } =
    useGraphCanvasApi();
  const pointersRef = useRef<ReturnType<typeof trackCanvasPointers>>(null);

  useTikzSync(
    isOpen ||
      (session ? session.draft !== null : hasStoredDraft || hasWaitingText),
  );

  useEffect(() => {
    if (!loadFailed) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [loadFailed, retry]);

  useEffect(() => {
    const pointers = trackCanvasPointers();
    pointersRef.current = pointers;
    return () => pointers.stop();
  }, []);

  useEffect(() => {
    if (dueText === undefined) return;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      async () => {
        let wasInView = false;
        const changed = await apply(
          {
            routeGraph,
            adoptRoutes: (next, routes) => {
              wasInView = isGraphInView();
              adoptRoutes(next, routes);
            },
            whenReleased: () =>
              pointersRef.current?.whenReleased() ?? Promise.resolve(),
          },
          controller.signal,
        );
        if (changed?.isNew) requestFit(changed.graph);
        else if (changed && wasInView) requestFit(changed.graph, "added");
      },
      isOpen ? APPLY_DELAY_MS : 0,
    );
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [
    adoptRoutes,
    apply,
    dueText,
    isGraphInView,
    isOpen,
    requestFit,
    routeGraph,
  ]);

  useEffect(() => {
    if (!session) return;
    // The editor can write its own text again, so only edited text is kept.
    const save = () =>
      writeStoredTikz(
        session.document.generated && !session.draft
          ? null
          : toStoredTikz(session),
      );
    const timeoutId = window.setTimeout(save, SAVE_DELAY_MS);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener("pagehide", save);
    };
  }, [session]);
}

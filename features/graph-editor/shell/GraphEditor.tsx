"use client";

import { useAtomValue } from "jotai";
import { useRef } from "react";

import { editorLayoutAtom, editorViewAtom } from "./state/editor-atoms";
import { graphStorageReadyAtom } from "./state/graph-atoms";

import dynamic from "next/dynamic";

const GraphCanvas = dynamic(
  () => import("../canvas/GraphCanvas").then((module) => module.GraphCanvas),
  { ssr: false },
);
import { GraphCanvasProvider } from "../canvas/GraphCanvasProvider";
import {
  useGraphEditorShortcuts,
  useGraphExternalStorageSync,
} from "../workflows/editing/graph-editor-hooks";
import { useTikzSession } from "../workflows/tikz/use-tikz-session";
import { useVisualViewport } from "../ui/hooks/use-visual-viewport";
import { useEditorLayoutObserver } from "../ui/chrome/editor-chrome-state";
import { EditorChrome } from "../ui/chrome/EditorChrome";
import { I18nProvider, useI18n } from "../i18n/I18nProvider";
import { appGuidePaths } from "@/lib/site-paths";
import { APP_NAME } from "@/lib/site-metadata";
import type { Locale } from "@/lib/locale";
import { useGraphWebMcp } from "../webmcp/use-graph-webmcp";
import { surface } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

export function GraphEditor({ initialLocale }: { initialLocale?: Locale }) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <GraphCanvasProvider>
        <GraphEditorContent />
      </GraphCanvasProvider>
    </I18nProvider>
  );
}

/** Follows every change of the text, which the rest of the editor need not. */
function TikzSession() {
  useTikzSession();
  return null;
}

function GraphEditorContent() {
  const { locale, messages } = useI18n();
  const graphStorageReady = useAtomValue(graphStorageReadyAtom);
  const layout = useAtomValue(editorLayoutAtom);
  const view = useAtomValue(editorViewAtom);
  const viewportRef = useRef<HTMLElement | null>(null);
  useVisualViewport(viewportRef);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEditorLayoutObserver(rootRef);
  useGraphEditorShortcuts();
  useGraphExternalStorageSync();
  useGraphWebMcp(graphStorageReady);

  return (
    <main
      ref={viewportRef}
      className="fixed inset-x-0 top-[var(--ge-viewport-top,0px)] flex h-[var(--ge-viewport-height,100dvh)] min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]"
    >
      <a
        href={appGuidePaths[locale]}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          surface.floating,
          "absolute -top-20 left-3 z-[100] inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-[var(--text)] focus:top-3 focus:outline-2 focus:outline-offset-2",
        )}
      >
        {messages.appMenu.guide}
      </a>
      <div
        ref={rootRef}
        data-layout={layout}
        data-view={view}
        className="@container/editor relative min-h-0 w-full flex-1 overflow-hidden"
      >
        {graphStorageReady ? (
          <>
            <GraphCanvas />
            <EditorChrome />
            <TikzSession />
          </>
        ) : null}
      </div>
      <h1 className="sr-only">{APP_NAME}</h1>
    </main>
  );
}

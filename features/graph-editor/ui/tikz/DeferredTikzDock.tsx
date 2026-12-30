"use client";

import { useStore } from "jotai";
import { surface } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";
import { downloadGraphText } from "../../adapters/browser/file-actions";
import { useI18n } from "../../i18n/I18nProvider";
import { tikzCopy } from "../../i18n/tikz-copy";
import { tikzCurrentTextAtom } from "../../shell/state/tikz-atoms";
import {
  createPanelLoader,
  LazyPanel,
  PanelLoadStatus,
} from "../chrome/LazyPanel";
import { PanelHeader } from "../chrome/PanelHeader";
import type { TikzDockProps } from "./TikzDock";

const dock = createPanelLoader(
  async () => (await import("./TikzDock")).TikzDock,
);
export const preloadTikzDock = dock.preload;

/** Keep the same element under the canvas resize observer while the editor loads. */
export function DeferredTikzDock(props: Omit<TikzDockProps, "onSave">) {
  const { mobile, graphTab, onClose, onFileError } = props;
  const { locale } = useI18n();
  const copy = tikzCopy[locale];
  const store = useStore();
  const save = () => {
    const text = store.get(tikzCurrentTextAtom);
    if (!text) return;
    try {
      downloadGraphText(text, "tikz");
    } catch {
      onFileError(copy.saveFailure);
    }
  };

  const placeholder = (retry?: () => void) => (
    <>
      <PanelHeader closeKey="Esc" title={copy.title} onClose={onClose} />
      <div className="p-3">
        <PanelLoadStatus label={copy.title} retry={retry} />
      </div>
    </>
  );

  return (
    <section
      // Marks what takes room away from the canvas, which it covers on phones.
      data-editor-dock={mobile ? undefined : ""}
      data-tikz-graph-toolbar={graphTab ? "" : undefined}
      aria-label={copy.title}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          event.altKey ||
          event.shiftKey
        )
          return;
        if (event.metaKey || event.ctrlKey) {
          if (event.key.toLowerCase() !== "s") return;
          event.preventDefault();
          if (!event.repeat) save();
        } else if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        surface.floating,
        "ge-code-panel ge-fade-in absolute top-[calc(var(--ge-top-chrome-bottom,70px)+8px)] z-[65] flex flex-col overflow-hidden rounded-xl",
        mobile
          ? cn("inset-x-3", !graphTab && "bottom-3")
          : "bottom-4 left-4 w-[var(--ge-dock-width)]",
      )}
    >
      <LazyPanel
        loader={dock}
        panelProps={{ ...props, onSave: save }}
        fallback={placeholder()}
        renderError={placeholder}
      />
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/controls";
import { useI18n } from "../../i18n/I18nProvider";
import { integrityCopy } from "../../i18n/integrity-copy";
import type { FilePanelProps } from "./FilePanels";
import { EditorPanelShell } from "./EditorPanelShell";
import { createPanelLoader, LazyPanel } from "./LazyPanel";

const filePanels = createPanelLoader(
  async () => (await import("./FilePanels")).FilePanels,
);
export const preloadFilePanels = filePanels.preload;

export function DeferredFilePanels(props: FilePanelProps) {
  const { visiblePanel } = props;
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (visiblePanel) setOpened(true);
  }, [visiblePanel]);

  // Keep the input draft, file format and PNG dimensions across panel switches.
  if (!visiblePanel && !opened) return null;
  return (
    <LazyPanel
      loader={filePanels}
      panelProps={props}
      fallback={<FilePanelPlaceholder {...props} />}
      renderError={(retry) => <FilePanelPlaceholder {...props} retry={retry} />}
    />
  );
}

function FilePanelPlaceholder({
  visiblePanel,
  layout,
  state,
  close,
  retry,
}: FilePanelProps & { retry?: () => void }) {
  const { messages, locale } = useI18n();
  if (!visiblePanel) return null;
  const starter = visiblePanel === "starter";
  const title = starter
    ? messages.chrome.starterTitle
    : messages.chrome[visiblePanel];
  return (
    <EditorPanelShell
      layout={layout}
      state={state}
      panel={visiblePanel}
      onClose={close}
      title={title}
      tall={starter}
      width={starter ? 760 : undefined}
    >
      {retry ? (
        <div role="alert" className="flex items-center gap-3">
          {messages.common.failed}
          <Button variant="secondary" onClick={retry}>
            {integrityCopy[locale].retry}
          </Button>
        </div>
      ) : (
        <div
          role="status"
          aria-busy="true"
          aria-label={title}
          className="ge-skeleton h-9 rounded-lg"
        />
      )}
    </EditorPanelShell>
  );
}

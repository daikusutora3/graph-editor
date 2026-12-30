"use client";

import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider";
import type { FilePanelProps } from "./FilePanels";
import { EditorPanelShell } from "./EditorPanelShell";
import { createPanelLoader, LazyPanel, PanelLoadStatus } from "./LazyPanel";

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
  const { messages } = useI18n();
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
      <PanelLoadStatus label={title} retry={retry} />
    </EditorPanelShell>
  );
}

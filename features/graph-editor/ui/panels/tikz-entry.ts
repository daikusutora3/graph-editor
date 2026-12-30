import type { KeyboardEvent } from "react";
import { preloadTikzDock } from "../tikz/DeferredTikzDock";
import { resolveGraphEditorShortcut } from "../../shell/state/editor-shortcuts";

/** Dialogs block canvas shortcuts. Keep T local to the focused command. */
export function tikzEntryProps(open: () => void) {
  return {
    "aria-keyshortcuts": "T",
    onPointerEnter: preloadTikzDock,
    onFocus: preloadTikzDock,
    onClick: open,
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (resolveGraphEditorShortcut(event.nativeEvent)?.type !== "toggle-view")
        return;
      event.preventDefault();
      open();
    },
  };
}

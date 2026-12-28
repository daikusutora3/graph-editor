import type { KeyboardEvent } from "react";
import { resolveGraphEditorShortcut } from "../../shell/state/editor-shortcuts";

/** Dialogs block canvas shortcuts. Keep T local to the focused command. */
export function tikzEntryProps(open: () => void) {
  return {
    "aria-keyshortcuts": "T",
    onClick: open,
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (resolveGraphEditorShortcut(event.nativeEvent)?.type !== "toggle-view")
        return;
      event.preventDefault();
      open();
    },
  };
}

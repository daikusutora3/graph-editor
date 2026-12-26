import {
  resolveGraphEditorShortcut,
  shouldPreventDefaultForGraphEditorShortcut,
} from "@/features/graph-editor/shell/state/editor-shortcuts";
import { shortcutPlatformValue } from "@/features/graph-editor/ui/hooks/shortcut-platform";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Shortcut resolution");

verifyShortcutResolver();
verifyShortcutPlatformLabels();
verifyShortcutPreventDefaultContract();

function verifyShortcutResolver() {
  expect(
    resolveGraphEditorShortcut(shortcutEvent({ metaKey: true, key: "z" }))
      ?.type === "undo",
    "Cmd/Ctrl+Z should resolve undo",
  );
  expect(
    resolveGraphEditorShortcut(
      shortcutEvent({ metaKey: true, shiftKey: true, key: "z" }),
    )?.type === "redo",
    "Shift+Cmd/Ctrl+Z should resolve redo",
  );
  expect(
    resolveGraphEditorShortcut(shortcutEvent({ ctrlKey: true, key: "y" }))
      ?.type === "redo",
    "Ctrl+Y should resolve redo for Windows-style redo",
  );
  expect(
    resolveGraphEditorShortcut(shortcutEvent({ ctrlKey: true, key: "a" }))
      ?.type === "select-all",
    "Cmd/Ctrl+A should resolve select all",
  );
  expect(
    resolveGraphEditorShortcut(shortcutEvent({ key: "n" }))?.type ===
      "set-mode",
    "N should resolve mode change",
  );
  expect(
    JSON.stringify(
      resolveGraphEditorShortcut(
        shortcutEvent({ key: "ArrowRight", shiftKey: true }),
      ),
    ) === JSON.stringify({ type: "nudge-selection", dx: 10, dy: 0 }),
    "Shift+ArrowRight should resolve a 10px nudge",
  );
  expect(
    JSON.stringify(
      resolveGraphEditorShortcut(
        shortcutEvent({ key: "ArrowDown", repeat: true }),
      ),
    ) ===
      JSON.stringify({ type: "nudge-selection", dx: 0, dy: 1, repeat: true }),
    "a held arrow key should be marked as a repeat",
  );
  expect(
    resolveGraphEditorShortcut(shortcutEvent({ metaKey: true, key: "q" })) ===
      null,
    "unknown modified keys should not resolve a shortcut",
  );

  for (const key of ["Enter", "F2"]) {
    expect(
      resolveGraphEditorShortcut(shortcutEvent({ key }))?.type ===
        "edit-selection",
      key + " should open the selected label",
    );
  }
  for (const guard of [
    { repeat: true },
    { shiftKey: true },
    { ctrlKey: true },
    { metaKey: true },
  ]) {
    expect(
      resolveGraphEditorShortcut(shortcutEvent({ key: "F2", ...guard })) ===
        null,
      "modified or held F2 should not trigger editing",
    );
  }
  for (const key of ["n", "l", "c", "Delete", "Enter", "F2", "ArrowRight"]) {
    for (const guard of [
      { altKey: true },
      { isComposing: true },
      { keyCode: 229 },
      { defaultPrevented: true },
    ]) {
      expect(
        resolveGraphEditorShortcut(shortcutEvent({ key, ...guard })) === null,
        `${key} should leave system, composition and already handled events untouched`,
      );
    }
  }
  expect(
    resolveGraphEditorShortcut(
      shortcutEvent({ key: "c", altKey: true, ctrlKey: true }),
    ) === null,
    "Alt+Ctrl+C should not consume an assistive shortcut or AltGr combination",
  );
  expect(
    resolveGraphEditorShortcut(
      shortcutEvent({ key: "z", metaKey: true, isComposing: true }),
    ) === null,
    "composition should preserve modified keystrokes as well as character keys",
  );
}

function verifyShortcutPlatformLabels() {
  expect(
    shortcutPlatformValue("MacIntel", "Mozilla/5.0") === "mac" &&
      shortcutPlatformValue("iPhone", "Mozilla/5.0") !== "mac" &&
      shortcutPlatformValue("MacIntel", "Mozilla/5.0 (iPad)") !== "mac" &&
      shortcutPlatformValue("Win32", "Mozilla/5.0") !== "mac",
    "shortcut labels should use Mac symbols only for macOS, not iOS or Windows",
  );
  expect(
    shortcutPlatformValue("MacIntel", "Mozilla/5.0") === "mac" &&
      shortcutPlatformValue("Win32", "Mozilla/5.0") === "other" &&
      shortcutPlatformValue("iPhone", "Mozilla/5.0") === "touch" &&
      shortcutPlatformValue("MacIntel", "Mozilla/5.0 (iPad)") === "touch" &&
      shortcutPlatformValue("MacIntel", "Mozilla/5.0 (Macintosh)", 5) ===
        "touch",
    "touch-only iOS devices should hide keyboard shortcut guidance",
  );
}

function verifyShortcutPreventDefaultContract() {
  expect(
    shouldPreventDefaultForGraphEditorShortcut({ type: "undo" }, false) ===
      true,
    "undo shortcut should always prevent the browser default",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "copy-selection" },
      false,
    ) === false,
    "empty copy shortcut should not prevent the browser default",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "copy-selection" },
      true,
    ) === true,
    "handled copy shortcut should prevent the browser default",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "paste-clipboard" },
      true,
    ) === true,
    "consumed paste shortcut should prevent the browser default",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "set-mode", mode: "node" },
      true,
    ) === false,
    "mode shortcuts should preserve the current non-preventing behavior",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "clear-interaction" },
      true,
    ) === false,
    "Escape shortcut should preserve the current non-preventing behavior",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "delete-selection" },
      true,
    ) === false,
    "delete shortcut should preserve the current non-preventing behavior",
  );
  expect(
    shouldPreventDefaultForGraphEditorShortcut(
      { type: "nudge-selection", dx: 1, dy: 0 },
      true,
    ) === true,
    "handled nudge shortcut should prevent the browser default",
  );
}

function shortcutEvent({
  altKey = false,
  ctrlKey = false,
  defaultPrevented = false,
  isComposing = false,
  key,
  keyCode = 0,
  metaKey = false,
  repeat = false,
  shiftKey = false,
}: {
  altKey?: boolean;
  ctrlKey?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  key: string;
  keyCode?: number;
  metaKey?: boolean;
  repeat?: boolean;
  shiftKey?: boolean;
}) {
  return {
    altKey,
    ctrlKey,
    defaultPrevented,
    isComposing,
    key,
    keyCode,
    metaKey,
    repeat,
    shiftKey,
  };
}

finish();

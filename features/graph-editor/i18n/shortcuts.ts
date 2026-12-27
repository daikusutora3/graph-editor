import type { Messages } from "./messages";

export const toolKeys = {
  select: "V",
  node: "N",
  edge: "E",
  layouts: "L",
  settings: ",",
} as const;

export type ShortcutPlatform = "mac" | "other" | "touch";

function keyboard(mac: boolean) {
  const mod = mac ? "⌘" : "Ctrl+";
  const shiftMod = mac ? "⇧⌘" : "Ctrl+Shift+";
  return {
    mod,
    shiftMod,
    shift: mac ? "⇧" : "Shift+",
    altMod: mac ? "⌥⌘" : "Ctrl+Alt+",
    undo: `${mod}Z`,
    redo: `${shiftMod}Z`,
    apply: `${mod}↵`,
  };
}

export const shortcutKeys = {
  mac: keyboard(true),
  other: keyboard(false),
  touch: undefined,
};

type ShortcutGroup = {
  title: string;
  rows: [action: string, key: string, ...alternatives: string[]][];
};

// The guide uses PC names and lists alternatives. The panel shows one key per action.
export function shortcutGroups(
  chrome: Messages["chrome"],
  display: ShortcutPlatform | "guide",
): ShortcutGroup[] {
  const guide = display === "guide";
  const { mod, shift, shiftMod, altMod, undo, redo } =
    display === "mac" ? shortcutKeys.mac : shortcutKeys.other;
  const drag = chrome.shortcutDrag;
  const items = chrome.shortcutItems;
  return [
    {
      title: chrome.shortcutGroups.modes,
      rows: [
        [items.select, toolKeys.select],
        [items.node, toolKeys.node],
        [items.edge, toolKeys.edge],
        [items.escape, "Esc"],
      ],
    },
    {
      title: chrome.shortcutGroups.edit,
      rows: [
        guide ? [items.delete, "Delete", "Backspace"] : [items.delete, "⌫"],
        [items.undo, undo],
        guide ? [items.redo, redo, "Ctrl+Y"] : [items.redo, redo],
        [items.selectAll, `${mod}A`],
        [items.rangeAll, `${shift}${drag}`],
        [items.rangeNodes, `${shiftMod}${drag}`],
        [items.rangeEdges, `${altMod}${drag}`],
        [items.copy, `${mod}C`],
        [items.cut, `${mod}X`],
        [items.paste, `${mod}V`],
        [items.color, "C"],
        [items.nudge, "←↑→↓"],
        [items.nudgeLarge, `${shift}←↑→↓`],
        guide ? [items.editLabel, "Enter", "F2"] : [items.editLabel, "↵"],
      ],
    },
    {
      title: chrome.shortcutGroups.view,
      rows: [
        [items.fit, `${shift}1`],
        [items.resetZoom, `${mod}0`],
        [items.layouts, toolKeys.layouts],
        [items.settings, toolKeys.settings],
        [items.tikz, "T"],
        [items.shortcuts, "?"],
      ],
    },
  ];
}

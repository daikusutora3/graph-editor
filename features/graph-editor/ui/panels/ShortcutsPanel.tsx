"use client";

import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import type { ShortcutPlatform } from "../hooks/shortcut-platform";

export function ShortcutsPanel({ platform }: { platform: ShortcutPlatform }) {
  const { messages } = useI18n();
  const mac = platform === "mac";
  const mod = mac ? "⌘" : "Ctrl+";
  const shift = mac ? "⇧" : "Shift+";
  const shiftMod = mac ? "⇧⌘" : "Ctrl+Shift+";
  const altMod = mac ? "⌥⌘" : "Ctrl+Alt+";
  const drag = messages.chrome.shortcutDrag;
  const items = messages.chrome.shortcutItems;
  const groups = [
    {
      title: messages.chrome.shortcutGroups.modes,
      rows: [
        [items.select, "V"],
        [items.node, "N"],
        [items.edge, "E"],
        [items.escape, "Esc"],
      ],
    },
    {
      title: messages.chrome.shortcutGroups.edit,
      rows: [
        [items.delete, "⌫"],
        [items.undo, `${mod}Z`],
        [items.redo, `${shiftMod}Z`],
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
        [items.editLabel, "↵"],
      ],
    },
    {
      title: messages.chrome.shortcutGroups.view,
      rows: [
        [items.fit, `${shift}1`],
        [items.resetZoom, `${mod}0`],
        [items.layouts, "L"],
        [items.settings, ","],
        [items.shortcuts, "?"],
      ],
    },
  ];

  return (
    <div className="@container/shortcuts">
      <div className="grid grid-cols-1 gap-x-7 gap-y-4 @min-[27rem]/shortcuts:grid-cols-2 @min-[27rem]/shortcuts:grid-rows-[auto_1fr]">
        {groups.map((group, index) => (
          <div
            key={group.title}
            className={cn(
              "flex flex-col gap-1",
              // The long editing list sits beside the two short ones.
              index === 1 &&
                "@min-[27rem]/shortcuts:col-start-2 @min-[27rem]/shortcuts:row-span-2 @min-[27rem]/shortcuts:row-start-1",
            )}
          >
            <h3 className="pb-1 text-meta font-semibold text-[var(--muted)]">
              {group.title}
            </h3>
            {group.rows.map(([label, key]) => (
              <div
                key={label}
                className="flex min-h-[30px] items-center justify-between gap-3 py-1 text-control text-[var(--text-2)]"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {label}
                </span>
                <kbd className="grid min-h-6 min-w-[26px] shrink-0 place-items-center rounded-md bg-[var(--fill)] px-1.5 font-mono text-control font-semibold text-[var(--text-2)]">
                  {key}
                </kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

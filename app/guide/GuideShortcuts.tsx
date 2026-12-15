import { cn } from "@/lib/utils";
import { guideVisualCopy } from "@/lib/guide-visual-content";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import type { AppLocale } from "@/lib/site-metadata";

type ShortcutGroup = {
  title: string;
  rows: [action: string, key: string, alternative?: string][];
};

/** The static guide lists PC keys and explains Mac modifiers above the list. */
export function GuideShortcuts({ locale }: { locale: AppLocale }) {
  const { chrome } = messagesByLocale[locale];
  const { drag, nudgeLarge } = guideVisualCopy[locale];
  const items = chrome.shortcutItems;
  const groups: ShortcutGroup[] = [
    {
      title: chrome.shortcutGroups.modes,
      rows: [
        [items.select, "V"],
        [items.node, "N"],
        [items.edge, "E"],
        [items.escape, "Esc"],
      ],
    },
    {
      title: chrome.shortcutGroups.edit,
      rows: [
        [items.delete, "Delete", "Backspace"],
        [items.undo, "Ctrl+Z"],
        [items.redo, "Ctrl+Shift+Z", "Ctrl+Y"],
        [items.selectAll, "Ctrl+A"],
        [items.rangeAll, `Shift+${drag}`],
        [items.rangeNodes, `Ctrl+Shift+${drag}`],
        [items.rangeEdges, `Ctrl+Alt+${drag}`],
        [items.copy, "Ctrl+C"],
        [items.cut, "Ctrl+X"],
        [items.paste, "Ctrl+V"],
        [items.color, "C"],
        [items.nudge, "←↑→↓"],
        [nudgeLarge, "Shift+←↑→↓"],
        [items.editLabel, "Enter", "F2"],
      ],
    },
    {
      title: chrome.shortcutGroups.view,
      rows: [
        [items.fit, "Shift+1"],
        [items.resetZoom, "Ctrl+0"],
        [items.layouts, "L"],
        [items.settings, ","],
        [items.shortcuts, "?"],
      ],
    },
  ];
  return (
    <div className="@container/shortcuts">
      <div className="grid grid-cols-1 items-start gap-x-7 gap-y-5 @min-[34rem]/shortcuts:grid-cols-[0.9fr_1.1fr] @min-[34rem]/shortcuts:grid-rows-[auto_1fr]">
        {groups.map((group, index) => (
          <section
            key={group.title}
            className={cn(
              "min-w-0",
              index === 1 &&
                "@min-[34rem]/shortcuts:col-start-2 @min-[34rem]/shortcuts:row-span-2 @min-[34rem]/shortcuts:row-start-1",
            )}
          >
            <h4 className="border-b border-[var(--line)] pb-2 text-sm font-semibold text-[var(--text)]">
              {group.title}
            </h4>
            <dl className="mt-1">
              {group.rows.map(([label, key, alternative]) => (
                <div
                  key={label}
                  className="flex min-h-10 items-center justify-between gap-2 py-1.5 text-sm text-[var(--text-2)]"
                >
                  <dt className="min-w-0 [overflow-wrap:anywhere]">{label}</dt>
                  <dd
                    className="flex flex-wrap justify-end gap-1"
                    dir="ltr"
                    translate="no"
                  >
                    {(alternative ? [key, alternative] : [key]).map(
                      (binding) => (
                        <kbd
                          key={binding}
                          className="grid min-h-6 min-w-[26px] place-items-center rounded-md bg-[var(--fill)] px-1.5 font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {binding}
                        </kbd>
                      ),
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

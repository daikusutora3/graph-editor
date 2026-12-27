"use client";

import { textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";

import { useI18n } from "../../i18n/I18nProvider";
import { shortcutGroups, type ShortcutPlatform } from "../../i18n/shortcuts";

export function ShortcutsPanel({ platform }: { platform: ShortcutPlatform }) {
  const { messages } = useI18n();
  const groups = shortcutGroups(messages.chrome, platform);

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
                <kbd className={textStyle.key}>{key}</kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

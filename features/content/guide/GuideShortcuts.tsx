import { textStyle } from "@/components/ui/surfaces";
import { cn } from "@/lib/utils";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { shortcutGroups } from "@/features/graph-editor/i18n/shortcuts";
import type { AppLocale } from "@/lib/site-metadata";

/** The static guide lists PC keys and explains Mac modifiers above the list. */
export function GuideShortcuts({ locale }: { locale: AppLocale }) {
  const { chrome } = messagesByLocale[locale];
  const groups = shortcutGroups(chrome, "guide");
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
              {group.rows.map(([label, ...bindings]) => (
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
                    {bindings.map((binding) => (
                      <kbd
                        key={binding}
                        className={cn(textStyle.key, "whitespace-nowrap")}
                      >
                        {binding}
                      </kbd>
                    ))}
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

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./Accordion.module.css";
import { reading } from "./reading";

/** Questions that open one at a time (`name` groups the `<details>`). */
export function Accordion({
  name,
  items,
  className,
}: {
  name: string;
  items: readonly { id: string; title: ReactNode; content: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={cn(reading.rows, className)}>
      {items.map((item) => (
        <details key={item.id} name={name} className={styles.item}>
          <summary
            className={cn(
              styles.summary,
              "group -mx-2 flex min-h-12 cursor-pointer list-none items-start gap-2 rounded-md px-2 py-2.5 text-base leading-7 font-medium text-[var(--text)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)] [&::-webkit-details-marker]:hidden",
            )}
          >
            <ChevronRight
              className={cn(
                styles.chevron,
                "mt-1.5 size-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ease-out group-hover:text-[var(--text)] motion-reduce:transition-none",
              )}
              aria-hidden="true"
            />
            <span className="min-w-0">{item.title}</span>
          </summary>
          <div className={cn("pb-5 sm:pl-6", reading.body)}>{item.content}</div>
        </details>
      ))}
    </div>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import { Segment } from "@/components/ui/Segment";
import { reading } from "@/components/content/reading";
import { tieSpaces } from "@/components/content/tie-spaces";
import { cn } from "@/lib/utils";

type Variant = { label: string; content: ReactNode; description: string };

/** Both examples are rendered on the server. Switching never touches editor storage. */
export function ExampleComparison({
  label,
  original,
  alternate,
}: {
  label: string;
  original: Variant;
  alternate: Variant;
}) {
  const [choice, setChoice] = useState<"original" | "alternate">("original");
  const selected = choice === "original" ? original : alternate;
  return (
    <div className={cn("mt-4", reading.frame)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--line)] px-4 py-2">
        <span className={reading.label}>{label}</span>
        <div className="max-w-44 grow basis-32 font-mono" translate="no">
          <Segment
            size="md"
            label={label}
            value={choice}
            options={[
              { label: original.label, value: "original" },
              { label: alternate.label, value: "alternate" },
            ]}
            onChange={setChoice}
          />
        </div>
      </div>
      <div key={choice}>{selected.content}</div>
      <p
        aria-live="polite"
        className={cn(
          "border-t border-[var(--line)] px-4 py-2.5 @max-[32rem]/reading:text-control",
          reading.caption,
        )}
      >
        {tieSpaces(selected.description)}
      </p>
    </div>
  );
}

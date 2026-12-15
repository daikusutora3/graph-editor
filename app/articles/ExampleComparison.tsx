"use client";

import { useState, type ReactNode } from "react";
import { Segment } from "@/components/ui/Segment";
import { reading } from "@/components/content/reading";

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
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={reading.label}>{label}</span>
        <div className="w-44 max-w-full font-mono" translate="no">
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
      <p aria-live="polite" className={`mt-2 ${reading.caption}`}>
        {selected.description}
      </p>
    </>
  );
}

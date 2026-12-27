import { rebaseTikzDraft } from "@/features/graph-editor/io/tikz/tikz-draft";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";

// Edits near both ends of a document require matching the lines in between.
const { measure, metrics } = createMeasurements(15, 4);
for (const count of [40, 2000]) {
  const lines = Array.from(
    { length: count },
    (_, i) => `  \\draw (v${i}) -- (v${i + 1});`,
  );
  const base = lines.join("\n");
  const note = base + " % note";
  const shortened = lines.slice(1).join("\n");
  const draft = lines
    .map((line, i) => (i === 0 || i === count - 1 ? line + " % note" : line))
    .join("\n");
  const drawn = lines
    .map((line, i) =>
      i % 5 === 0 || i === count - 1 ? line.replace("draw", "draw[red]") : line,
    )
    .join("\n");
  measure(`${count} lines, one edit`, () =>
    rebaseTikzDraft(base, note, shortened),
  );
  measure(`${count} lines, concurrent edits`, () =>
    rebaseTikzDraft(base, draft, drawn),
  );
}
const { changed, missing } = reportMetrics(metrics);
if (changed || missing) throw new Error("TikZ draft differs from the baseline");

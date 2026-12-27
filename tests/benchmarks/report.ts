import { readFileSync, writeFileSync } from "node:fs";
import { argument } from "./cli";

type Result = { name: string; medianMs: number; signature: string };

// Some saved reports are metric arrays. Others also record the timing settings.
type Report<T> =
  | T[]
  | { metrics: T[]; iterations: number; sliceMs?: number; warmups?: number };

function readMetrics<T>(report: Report<T>) {
  return Array.isArray(report) ? report : report.metrics;
}

export function saveReport(report: unknown, output = argument("--output")) {
  const json = JSON.stringify(report, null, 2);
  if (output) writeFileSync(output, `${json}\n`);
  return json;
}

export function printReport(report: unknown, output?: string) {
  console.log(saveReport(report, output));
}

export function reportMetrics<T extends Result>(
  report: Report<T>,
  compare: (before: T, current: T) => Record<string, unknown> = (
    before,
    current,
  ) => ({
    speedup: before.medianMs / current.medianMs,
  }),
) {
  const path = argument("--baseline");
  const previous = path
    ? readMetrics<T>(JSON.parse(readFileSync(path, "utf8")))
    : [];
  const byName = new Map(previous.map((metric) => [metric.name, metric]));
  const metrics = readMetrics(report);
  let changed = false;
  let missing = previous.length !== metrics.length;

  for (const metric of metrics) {
    const before = byName.get(metric.name);
    if (!before) {
      missing = true;
      console.log(JSON.stringify(metric));
      continue;
    }
    const sameOutput = before.signature === metric.signature;
    if (!sameOutput) changed = true;
    console.log(
      JSON.stringify({
        ...metric,
        previousMedianMs: before.medianMs,
        ...compare(before, metric),
        sameOutput,
      }),
    );
  }

  saveReport(report);
  return { changed, missing: !!path && missing };
}

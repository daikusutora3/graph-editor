function orderedSamples(values: readonly number[]) {
  if (!values.length) throw new Error("Expected at least one timing sample");
  return values.toSorted((a, b) => a - b);
}

// Saved reports differ when sample count × fraction is an integer.
// Canvas updates use nearest rank. Serialization uses the next sample.
export function nearestRank(values: readonly number[], fraction: number) {
  return orderedSamples(values)[Math.ceil(values.length * fraction) - 1]!;
}

export function upperPercentile(values: readonly number[], fraction: number) {
  const index = Math.min(
    values.length - 1,
    Math.floor(values.length * fraction),
  );
  return orderedSamples(values)[index]!;
}

export function upperMedian(values: readonly number[]) {
  return upperPercentile(values, 0.5);
}

export function median(values: readonly number[]) {
  const sorted = orderedSamples(values);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function compareTimings({
  before,
  after,
}: {
  before: number[];
  after: number[];
}) {
  const afterMs = upperMedian(after);
  if (before.length === 0) return { afterMs };
  const beforeMs = upperMedian(before);
  return { beforeMs, speedup: beforeMs / afterMs, afterMs };
}

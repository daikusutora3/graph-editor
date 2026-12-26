function orderedSamples(values: readonly number[]) {
  if (!values.length) throw new Error("Expected at least one timing sample");
  return values.toSorted((a, b) => a - b);
}

// Keep comparisons with saved runs that selected the higher middle sample.
export function upperMedian(values: readonly number[]) {
  return orderedSamples(values)[Math.floor(values.length / 2)]!;
}

export function median(values: readonly number[]) {
  const sorted = orderedSamples(values);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

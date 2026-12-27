import assert from "node:assert/strict";
import { createMeasurements } from "../../benchmarks/measurements";
import {
  median,
  nearestRank,
  upperMedian,
  upperPercentile,
} from "../../benchmarks/statistics";
import { outputSignature, sha256 } from "../../fixtures/signatures";

// A change in rank convention would shift the baseline even with identical timings.
const timings = Array.from({ length: 20 }, (_, index) => 20 - index);
assert.equal(nearestRank(timings, 0.5), 10);
assert.equal(median(timings), 10.5);
assert.equal(upperMedian(timings), 11);
assert.equal(nearestRank(timings, 0.95), 19);
assert.equal(upperPercentile(timings, 0.95), 20);
assert.equal(timings[0], 20);
assert.throws(() => median([]), /at least one timing sample/);

const routes = new Map([
  ["b", 1],
  ["a", 2],
]);
assert.equal(outputSignature(routes), sha256('[["b",1],["a",2]]'));
assert.notEqual(
  outputSignature(routes),
  outputSignature(new Map([...routes].reverse())),
);
assert.notEqual(outputSignature("text"), sha256("text"));

const { measure, measureSliced, metrics } = createMeasurements(2, 1);
const calls: string[] = [];
measure(
  "ordered",
  () => {
    calls.push("run");
    return routes;
  },
  () => calls.push("cleanup"),
);
assert.deepEqual(calls, ["run", "cleanup", "run", "cleanup", "run", "cleanup"]);
measureSliced("resumed", function* () {
  yield;
  return routes;
});
assert.deepEqual(
  metrics.map((item) => item.signature),
  [outputSignature(routes), outputSignature(routes)],
);
console.log("Benchmark rank, signature and cleanup checks passed");

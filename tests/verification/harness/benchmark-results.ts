import assert from "node:assert/strict";
import {
  createMeasurements,
  runAlternatingPair,
} from "../../benchmarks/measurements";
import { assertSameWork } from "../../benchmarks/report";
import {
  compareTimings,
  median,
  nearestRank,
  upperMedian,
  upperPercentile,
} from "../../benchmarks/statistics";
import {
  lineCycleGraph,
  withDocumentNodeOrder,
} from "../../fixtures/cycle-graphs";
import { finishTaskWithSteps } from "../../fixtures/finish-task";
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
assert.deepEqual(compareTimings({ before: [], after: [1, 2] }), { afterMs: 2 });
assert.deepEqual(compareTimings({ before: [4, 2], after: [1, 2] }), {
  beforeMs: 4,
  afterMs: 2,
  speedup: 2,
});

const work = { signature: "positions", steps: 2, kernels: { force_layout: 1 } };
assertSameWork(structuredClone(work), work);
for (const change of [{ signature: "other" }, { steps: 3 }, { kernels: {} }]) {
  assert.throws(() => assertSameWork({ ...work, ...change }, work));
}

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

// The history baseline signs the serialized document, including field order.
const generated = lineCycleGraph(1, 0);
const savedGraph = withDocumentNodeOrder(generated);
assert.equal(
  JSON.stringify(savedGraph.nodes[0]),
  '{"id":"n0","label":"0","order":0,"x":0,"y":0}',
);
assert.deepEqual(savedGraph, generated);
assert.notEqual(outputSignature(savedGraph), outputSignature(generated));

const order: string[] = [];
for (let round = 0; round < 2; round++) {
  const pair = runAlternatingPair(
    round,
    () => order.push("baseline"),
    () => order.push("candidate"),
  );
  assert.deepEqual(pair, round === 0 ? [1, 2] : [4, 3]);
}
assert.deepEqual(order, ["baseline", "candidate", "candidate", "baseline"]);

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
function* resumedRoutes() {
  yield;
  return routes;
}
assert.deepEqual(finishTaskWithSteps(resumedRoutes()), {
  value: routes,
  steps: 2,
});
measureSliced("resumed", resumedRoutes);
assert.deepEqual(
  metrics.map((item) => item.signature),
  [outputSignature(routes), outputSignature(routes)],
);
console.log("Benchmark rank, signature and cleanup checks passed");

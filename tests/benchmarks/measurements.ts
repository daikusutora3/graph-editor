import { createHash } from "node:crypto";
import { runTaskSlice } from "@/features/graph-editor/compute/run-in-slices";
import { upperMedian } from "./statistics";

export function outputSignature(value: unknown) {
  return createHash("sha256")
    .update(JSON.stringify(value instanceof Map ? [...value] : value))
    .digest("hex");
}

type Timing = {
  name: string;
  medianMs: number;
  maxMs: number;
  maxSliceMs?: number;
  signature: string;
};

export function timeOperation<T>(
  run: () => T,
  iterations: number,
  warmups: number,
  cleanup?: () => void,
) {
  for (let i = 0; i < warmups; i++) {
    run();
    cleanup?.();
  }
  const times: number[] = [];
  let result!: T;
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    result = run();
    times.push(performance.now() - start);
    cleanup?.();
  }
  return { result, medianMs: upperMedian(times), maxMs: Math.max(...times) };
}

export function createMeasurements(iterations: number, warmups = 1) {
  const metrics: Timing[] = [];

  function measure<T>(
    name: string,
    run: () => T,
    cleanup?: () => void,
    canonicalize: (value: T) => unknown = (value) => value,
  ) {
    const { result, medianMs, maxMs } = timeOperation(
      run,
      iterations,
      warmups,
      cleanup,
    );
    metrics.push({
      name,
      medianMs,
      maxMs,
      signature: outputSignature(canonicalize(result)),
    });
  }

  // Measure only the work inside each slice. Task setup and scheduling
  // between slices are outside the timings used in saved baselines.
  function measureSliced<T>(
    name: string,
    createTask: () => Generator<void, T>,
  ) {
    const totals: number[] = [];
    let maxSliceMs = 0;
    let result!: T;
    for (let i = 0; i < iterations; i++) {
      const task = createTask();
      let total = 0;
      while (true) {
        const start = performance.now();
        const step = runTaskSlice(task, start);
        const elapsed = performance.now() - start;
        total += elapsed;
        maxSliceMs = Math.max(maxSliceMs, elapsed);
        if (step.done) {
          result = step.value;
          break;
        }
      }
      totals.push(total);
    }
    metrics.push({
      name,
      medianMs: upperMedian(totals),
      maxMs: Math.max(...totals),
      maxSliceMs,
      signature: outputSignature(result),
    });
  }
  return { measure, measureSliced, metrics };
}

export const SLICE_MS = 4;

/** Complete a task synchronously when the caller needs an immediate result. */
export function runTask<T>(task: Generator<void, T>) {
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

/** Advance at least one step, even if setup has already used the time budget. */
export function runTaskSlice<T>(
  task: Generator<void, T>,
  start = performance.now(),
) {
  const deadline = start + SLICE_MS;
  let step = task.next();
  while (!step.done && performance.now() < deadline) step = task.next();
  return step;
}

/**
 * Runs a task in short slices, so that the page stays responsive meanwhile.
 * Null once `signal` is aborted.
 */
export async function runInSlices<T>(
  task: Generator<void, T>,
  signal: AbortSignal,
): Promise<T | null> {
  while (!signal.aborted) {
    const step = runTaskSlice(task);
    if (step.done) return step.value;
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return null;
}

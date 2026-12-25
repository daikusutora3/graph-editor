const SLICE_MS = 4;

/**
 * Runs a task in short slices, so that the page stays responsive meanwhile.
 * Null once `signal` is aborted.
 */
export async function runInSlices<T>(
  task: Generator<void, T>,
  signal: AbortSignal,
): Promise<T | null> {
  while (!signal.aborted) {
    const deadline = performance.now() + SLICE_MS;
    let step = task.next();
    while (!step.done && performance.now() < deadline) step = task.next();
    if (step.done) return step.value;
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return null;
}

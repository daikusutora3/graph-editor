/** Finish a cooperative task synchronously when a test needs only its result. */
export function runTask<T>(task: Generator<void, T>) {
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

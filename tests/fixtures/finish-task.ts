// Exercise the iterator independently of the synchronous production runner.
// The limit catches tasks that keep yielding without returning a result.
export function finishTask<T>(task: Iterator<unknown, T>): T {
  let step = task.next();
  let steps = 0;
  while (!step.done && steps++ < 100_000) step = task.next();
  if (!step.done)
    throw new Error("Task did not finish within 100,000 yield steps");
  return step.value;
}

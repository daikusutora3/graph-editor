// Exercise the iterator independently of the synchronous production runner.
// The limit catches tasks that keep yielding without returning a result.
export function finishTaskWithSteps<T>(task: Iterator<unknown, T>) {
  // Step counts include the final next() that returns the result.
  for (let yields = 0; yields <= 100_000; yields++) {
    const step = task.next();
    if (step.done) return { value: step.value, steps: yields + 1 };
  }
  throw new Error("Task did not finish within 100,000 yield steps");
}

export function finishTask<T>(task: Iterator<unknown, T>): T {
  return finishTaskWithSteps(task).value;
}

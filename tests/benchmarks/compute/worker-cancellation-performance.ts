import { benchmarkWorkerCancellation } from "../../fixtures/worker-cancellation";

console.log(
  JSON.stringify(
    await benchmarkWorkerCancellation({ clientPath: process.argv[2] }),
    null,
    2,
  ),
);

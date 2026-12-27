import { runBrowserHarness } from "../../fixtures/browser-harness.mjs";
import { printReport } from "../report.ts";

const report = await runBrowserHarness(
  new URL("./export-matrix-performance.ts", import.meta.url),
  (page) => page.evaluate(() => globalThis.runExportMatrixBenchmark()),
);
printReport(report);

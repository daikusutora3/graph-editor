import { runBrowserHarness } from "../../fixtures/browser-harness.mjs";
import { printReport } from "../report.ts";

const report = await runBrowserHarness(
  new URL("./range-selection-preview.ts", import.meta.url),
  (page) => page.evaluate(() => globalThis.runRangeSelectionPreviewBenchmark()),
);
printReport(report);

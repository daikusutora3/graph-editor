import { readFileSync } from "node:fs";
import { runBrowserHarness } from "../../fixtures/browser-harness.mjs";
import { argument } from "../cli.ts";
import { saveReport } from "../report.ts";

const overlayPath = argument("--overlay-source");
const savedSource = overlayPath ? readFileSync(overlayPath, "utf8") : null;
const hitboxesPath = argument("--hitboxes-source");
const savedHitboxesSource = hitboxesPath
  ? readFileSync(hitboxesPath, "utf8")
  : null;

const report = await runBrowserHarness(
  new URL("./canvas-hitboxes.tsx", import.meta.url),
  async (page) => {
    const result = await page.evaluate(() =>
      globalThis.runCanvasHitboxBenchmark(),
    );
    result.hitboxReads = await page.evaluate(() =>
      globalThis.runCanvasHitboxReadBenchmark(),
    );
    return result;
  },
  {
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "saved-hitbox-source",
        setup(builder) {
          if (savedSource !== null) {
            builder.onLoad(
              { filter: /GraphCanvas(?:Node|Edge)Hitboxes\.tsx$/ },
              () => ({
                contents: savedSource,
                loader: "tsx",
              }),
            );
          }
          if (savedHitboxesSource !== null) {
            builder.onLoad({ filter: /graph-canvas-hitboxes\.ts$/ }, () => ({
              contents: savedHitboxesSource,
              loader: "ts",
            }));
          }
        },
      },
    ],
  },
);
saveReport(report);
const baselinePath = argument("--baseline");
if (baselinePath) {
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  report.comparison = report.results.map((result) => {
    const previous = baseline.results.find(
      (candidate) => candidate.operation === result.operation,
    );
    return {
      operation: result.operation,
      beforeMedianMs: previous?.medianMs,
      afterMedianMs: result.medianMs,
      ratio: previous ? result.medianMs / previous.medianMs : null,
    };
  });
}
console.log(JSON.stringify(report, null, 2));

import { build } from "bun";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { argument } from "../cli.ts";

const temporary = mkdtempSync(join(tmpdir(), "graph-editor-hitboxes-"));
const bundle = join(temporary, "canvas-hitboxes.js");
let browser;
try {
  const overlayPath = argument("--overlay-source");
  const savedSource = overlayPath ? readFileSync(overlayPath, "utf8") : null;
  const hitboxesPath = argument("--hitboxes-source");
  const savedHitboxesSource = hitboxesPath
    ? readFileSync(hitboxesPath, "utf8")
    : null;
  const buildResult = await build({
    entrypoints: [
      fileURLToPath(new URL("./canvas-hitboxes.tsx", import.meta.url)),
    ],
    target: "browser",
    format: "iife",
    outdir: temporary,
    naming: "canvas-hitboxes.js",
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
  });
  if (!buildResult.success) throw new Error(buildResult.logs.join("\n"));
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  await page.addScriptTag({ path: bundle });
  const report = await page.evaluate(() =>
    globalThis.runCanvasHitboxBenchmark(),
  );
  report.hitboxReads = await page.evaluate(() =>
    globalThis.runCanvasHitboxReadBenchmark(),
  );
  const outputPath = argument("--output");
  if (outputPath) {
    writeFileSync(outputPath, JSON.stringify(report, null, 2));
  }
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
} finally {
  await browser?.close();
  rmSync(temporary, { recursive: true, force: true });
}

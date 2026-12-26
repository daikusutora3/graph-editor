import { build } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { argument } from "../cli.ts";

const temporary = mkdtempSync(join(tmpdir(), "graph-editor-range-"));
let browser;
try {
  const result = await build({
    entrypoints: [
      fileURLToPath(new URL("./range-selection-preview.ts", import.meta.url)),
    ],
    target: "browser",
    format: "iife",
    outdir: temporary,
    naming: "range.js",
  });
  if (!result.success) throw new Error(result.logs.join("\n"));
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  await page.addScriptTag({ path: join(temporary, "range.js") });
  const report = await page.evaluate(() =>
    globalThis.runRangeSelectionPreviewBenchmark(),
  );
  const outputPath = argument("--output");
  if (outputPath) writeFileSync(outputPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  rmSync(temporary, { recursive: true, force: true });
}

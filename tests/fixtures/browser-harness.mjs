import { build } from "bun";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { collectPageErrors } from "./browser-editor.ts";

// The isolated harnesses run a single self-contained script on a blank page.
export async function runBrowserHarness(entry, run, options = {}) {
  const result = await build({
    entrypoints: [fileURLToPath(entry)],
    target: "browser",
    format: "iife",
    ...options,
  });
  if (!result.success) throw new Error(result.logs.join("\n"));
  const bundle = result.outputs.find((file) => file.kind === "entry-point");
  if (!bundle) throw new Error(`Missing browser bundle for ${entry.pathname}`);

  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage();
    const errors = collectPageErrors(page);
    await page.addScriptTag({ content: await bundle.text() });
    const report = await run(page);
    if (errors.length) throw new Error(errors.join("\n"));
    return report;
  } finally {
    await browser.close();
  }
}

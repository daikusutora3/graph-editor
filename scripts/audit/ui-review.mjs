import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import {
  applySample,
  starterPanel,
  waitForCanvas,
} from "../../tests/fixtures/browser-editor.ts";
import { createReviewContext } from "../../tests/fixtures/browser-viewport.ts";
import { messagesByLocale } from "../../features/graph-editor/i18n/messages.ts";

import {
  captureFilename,
  capturePrefix,
  hasGeometryFindings,
  measureEditorGeometry,
} from "./ui-review-capture.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3310";
const output = process.env.OUTPUT_DIR ?? "/tmp/graph-editor-ui-review/before";
const widths = (
  process.env.WIDTHS ??
  "320,375,414,600,639,640,767,768,959,960,1024,1279,1280,1440,1920,2560"
)
  .split(",")
  .map(Number);
const themes = (process.env.THEMES ?? "light,dark").split(",");
const locales = (process.env.LOCALES ?? "ja").split(",");
const heights = (process.env.HEIGHTS ?? "900").split(",").map(Number);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const results = [];
const errors = [];
try {
  for (const locale of locales)
    for (const theme of themes)
      for (const width of widths)
        for (const height of heights) {
          const context = await createReviewContext(browser, {
            viewport: { width, height },
            theme,
            permissions: ["clipboard-read", "clipboard-write"],
          });
          const page = await context.newPage();
          page.setDefaultTimeout(8000);
          page.on("pageerror", (error) =>
            errors.push({ locale, theme, width, message: error.message }),
          );
          const profile = { locale, theme, width, height };
          const { button, input: textarea } = starterPanel(page);
          const messages = messagesByLocale[locale];
          if (!messages) throw new Error(`Unsupported locale: ${locale}`);
          const { chrome, appMenu, toolbar } = messages;
          const capture = async (state) => {
            await page.mouse.move(1, Math.floor(height / 2));
            await page.waitForTimeout(240);
            const geometry = await page.evaluate(measureEditorGeometry);
            const record = { ...profile, state };
            const file = captureFilename(record);
            await page.screenshot({
              path: `${output}/${file}`,
              animations: "disabled",
            });
            results.push({ ...record, file, ...geometry });
          };
          const close = async () => {
            await page.keyboard.press("Escape");
            await page.waitForTimeout(200);
          };
          await page.goto(
            locale === "ja" ? base : `${base}/${locale.toLowerCase()}`,
            { waitUntil: "networkidle" },
          );
          await waitForCanvas(page);
          await page.addStyleTag({
            content: "nextjs-portal { display: none !important; }",
          });
          await capture("empty");
          await button(chrome.openStarter).click();
          await capture("import-empty");
          await textarea.fill("4 4\n1 2\n2 3\n2 4\n3 4");
          await page.waitForTimeout(500);
          await capture("import-valid");
          await textarea.fill("not a graph");
          await page.waitForTimeout(500);
          await capture("import-invalid");
          await textarea.fill("");
          await button(chrome.starterUseSample).click();
          await page.locator("[data-sample-kind=cycle]").waitFor();
          await capture("samples");
          const search = page.getByRole("searchbox");
          await search.fill("cycle");
          await capture("samples-search");
          await search.fill("zzzznomatch");
          await capture("samples-empty");
          await search.clear();
          await applySample(page, "cycle");
          await capture("graph");
          const node = page.locator("button.ge-select-node-hitbox").first();
          await node.click();
          await capture("node-selected");
          await node.press("Enter");
          await capture("node-edit");
          await close();
          await node.click({ button: "right" });
          await capture("context-menu");
          await close();
          await button(toolbar.modes.select.label).click();
          await page.keyboard.press("ControlOrMeta+a");
          await capture("multi-selected");
          await close();
          for (const [state, label] of [
            ["layouts", chrome.layouts],
            ["settings", chrome.settings],
            ["menu", chrome.menu],
            ["export", chrome.export],
            ["png", chrome.png],
            ["app-menu", appMenu.open],
          ]) {
            if (!(await button(label).count())) continue;
            await button(label).click();
            if (state === "png")
              await page.locator("[data-editor-panel=png] img").waitFor();
            await capture(state);
            if (state === "export") {
              const format = page.locator("[data-editor-panel=export] select");
              for (const value of ["json", "tikz"]) {
                await format.selectOption(value);
                await capture(`export-${value}`);
              }
            }
            if (state === "app-menu") {
              await page
                .getByRole("menuitem", { name: new RegExp(chrome.shortcuts) })
                .click();
              await capture("shortcuts");
            }
            await close();
          }
          await button(toolbar.modes.node.label).click();
          await capture("draw-node");
          await button(toolbar.modes.edge.label).click();
          await capture("draw-edge");
          await context.close();
          console.log(`${capturePrefix(profile)}: captured`);
          await writeFile(
            `${output}/manifest.json`,
            JSON.stringify({ base, results, errors }, null, 2),
          );
        }
} finally {
  await browser.close();
}
const findings = results.filter(hasGeometryFindings);
console.log(
  JSON.stringify(
    {
      screenshots: results.length,
      findings: findings.map(({ file, offscreen, clipped }) => ({
        file,
        offscreen,
        clipped,
      })),
      errors,
    },
    null,
    2,
  ),
);
if (errors.length || (process.env.FAIL_ON_FINDINGS === "1" && findings.length))
  process.exitCode = 1;

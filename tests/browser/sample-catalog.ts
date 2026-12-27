/* oxlint-disable no-await-in-loop */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  collectPageErrors,
  openEditor,
  openSampleGallery,
  waitForStoredGraph,
} from "../fixtures/browser-editor";
import { sampleGraphGroups } from "../../features/graph-editor/samples/registry";
import { getSampleParameters } from "../../features/graph-editor/samples/sample-parameters";

const browser = await chromium.launch();
const base = process.env.BASE_URL ?? "http://127.0.0.1:3310";
const context = await browser.newContext({
  viewport: { width: 375, height: 900 },
});
const page = await context.newPage();
const samples = sampleGraphGroups.flatMap((group) => group.samples);
const errors = collectPageErrors(page);
try {
  await openEditor(page, base, "en");
  for (const sample of samples) {
    await openSampleGallery(page);
    const card = page.locator(`[data-sample-kind="${sample.kind}"]`);
    await card.scrollIntoViewIfNeeded();
    const parameters = getSampleParameters(sample.kind);

    if (parameters.length) {
      const input = card.locator("input").first();
      await input.fill("");
      assert(await card.locator('button[type="submit"]').isDisabled());
      await input.fill("abc");
      assert(await card.locator('button[type="submit"]').isDisabled());
      await input.fill(String(parameters[0].defaultValue));
    }
    await card.locator("[data-sample-stats]").waitFor();
    const counts = (
      await card.locator("[data-sample-stats]").innerText()
    ).match(/(\d+) nodes \/ (\d+) edges/);
    assert(counts, sample.kind);
    await card.locator('button[type="submit"]').click();
    await page
      .locator('[data-editor-panel="starter"]')
      .waitFor({ state: "detached" });
    await waitForStoredGraph(page, {
      nodes: Number(counts[1]),
      edges: Number(counts[2]),
    });
    console.log(
      `${sample.kind}: parameter validation, create and save passed (${counts[1]} / ${counts[2]})`,
    );
  }
  assert.deepEqual(errors, []);
  console.log(`All ${samples.length} samples passed at 375px`);
} finally {
  await browser.close();
}

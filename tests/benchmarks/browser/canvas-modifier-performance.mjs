import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  canvasHandle,
  collectPageErrors,
  openStoredGraph,
} from "../../fixtures/browser-editor.ts";

import { gridCycleGraph } from "../../fixtures/cycle-graphs.ts";
import { printReport } from "../report.ts";

/* eslint-disable no-await-in-loop -- Each keyboard interaction must settle before the next measurement. */

const fixture = gridCycleGraph(1000, 5000);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
const reports = [];
try {
  for (let sample = 0; sample < Number(process.env.SAMPLES ?? 5); sample++) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = collectPageErrors(page);
    await openStoredGraph(
      page,
      process.env.BASE_URL ?? "http://127.0.0.1:3123/en",
      JSON.stringify(fixture),
    );
    const canvas = await canvasHandle(page);
    await canvas.evaluate(({ cy }) => {
      cy.zoom(1);
      cy.pan({ x: 200, y: 250 });
    });
    await page.waitForTimeout(300);
    const state = await page.evaluateHandle(() => {
      const frames = [];
      const tasks = [];
      let active = true;
      let last = performance.now();
      const observer = new PerformanceObserver((entries) => {
        tasks.push(...entries.getEntries().map((entry) => entry.duration));
      });
      observer.observe({ type: "longtask", buffered: false });
      function frame(time) {
        if (!active) return;
        frames.push(time - last);
        last = time;
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      return {
        finish() {
          active = false;
          observer.disconnect();
          return {
            frames,
            tasks,
            nodeCount: document.querySelectorAll(".ge-select-node-hitbox")
              .length,
            edgeCount: document.querySelectorAll(".ge-select-edge-hitbox")
              .length,
            pathCount: document.querySelectorAll(
              "[data-selection-hitboxes] path",
            ).length,
          };
        },
      };
    });
    for (let cycle = 0; cycle < 10; cycle++) {
      await page.keyboard.down("Shift");
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await page.keyboard.up("Shift");
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
    }
    const result = await state.evaluate((value) => value.finish());
    await state.dispose();
    assert.equal(result.nodeCount, 1000);
    assert.equal(result.edgeCount, 5000);
    assert.equal(result.pathCount, 5000);
    assert.deepEqual(errors, []);
    const sorted = result.frames.toSorted((a, b) => a - b);
    reports.push({
      sample,
      nodeCount: result.nodeCount,
      edgeCount: result.edgeCount,
      pathCount: result.pathCount,
      frameMedianMs: sorted[Math.floor(sorted.length / 2)],
      frameMaxMs: Math.max(...result.frames),
      longTasks: result.tasks,
      errors,
    });
    await page.close();
  }
  printReport(reports);
} finally {
  await browser.close();
}

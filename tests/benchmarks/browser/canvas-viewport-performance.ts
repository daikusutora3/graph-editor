import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  canvasHandle,
  collectPageErrors,
  openStoredGraph,
} from "../../fixtures/browser-editor";

import { gridCycleGraph } from "../../fixtures/cycle-graphs";
import { printReport } from "../report";

/* eslint-disable no-await-in-loop -- Each viewport update must settle before measuring the next one. */

const browser = await chromium.launch();
const reports: unknown[] = [];
try {
  for (const [nodeCount, edgeCount] of [
    [100, 400],
    [1000, 5000],
  ] as const) {
    const graph = gridCycleGraph(nodeCount, edgeCount);
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = collectPageErrors(page);
    await openStoredGraph(
      page,
      process.env.BASE_URL ?? "http://127.0.0.1:3123/en",
      JSON.stringify(graph),
    );
    await page.waitForTimeout(500);
    const canvas = await canvasHandle(page);
    const metrics = await canvas.evaluate(async ({ cy }) => {
      const frames: number[] = [];
      const tasks: number[] = [];
      let active = true;
      let last = performance.now();
      function frame(time: number) {
        if (!active) return;
        frames.push(time - last);
        last = time;
        requestAnimationFrame(frame);
      }
      const observer = new PerformanceObserver((list) => {
        tasks.push(...list.getEntries().map((entry) => entry.duration));
      });
      observer.observe({ type: "longtask", buffered: false });
      requestAnimationFrame(frame);
      const nextFrame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const panHandlers: number[] = [];
      for (let index = 0; index < 45; index++) {
        await nextFrame();
        const start = performance.now();
        cy.pan({ x: 300 + index * 3, y: 250 + index * 2 });
        panHandlers.push(performance.now() - start);
      }
      const panFrames = frames.splice(0);
      const panTasks = tasks.splice(0);
      const zoomHandlers: number[] = [];
      for (let index = 0; index < 15; index++) {
        await nextFrame();
        const start = performance.now();
        cy.zoom(0.3 + index * 0.01);
        zoomHandlers.push(performance.now() - start);
        await nextFrame();
        await nextFrame();
      }
      await nextFrame();
      await nextFrame();
      active = false;
      observer.disconnect();
      const statistics = (values: number[]) => ({
        medianMs: values.toSorted((a, b) => a - b)[
          Math.floor(values.length / 2)
        ],
        maxMs: Math.max(...values),
      });
      return {
        nodeCount: cy.nodes().length,
        edgeCount: cy.edges().length,
        panHandler: statistics(panHandlers),
        panFrames: statistics(panFrames),
        panTasks,
        zoomHandler: statistics(zoomHandlers),
        zoomFrames: statistics(frames),
        zoomTasks: tasks,
      };
    });
    assert.equal(
      metrics.nodeCount,
      nodeCount,
      "all benchmark nodes are loaded",
    );
    assert.equal(
      metrics.edgeCount,
      edgeCount,
      "all benchmark edges are loaded",
    );
    assert.deepEqual(errors, [], "benchmark page has no runtime errors");
    reports.push({ ...metrics, errors });
    await page.close();
  }
  printReport(reports);
} finally {
  await browser.close();
}

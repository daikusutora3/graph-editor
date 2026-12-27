import type { Core } from "cytoscape";
import type { Browser, Page } from "playwright";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import type { Locale } from "@/lib/locale";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import type { SampleGraphKind } from "@/features/graph-editor/samples/sample-graphs";

export function collectPageErrors(page: Page, errors: string[] = []) {
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

export function waitForCanvas(page: Page) {
  return page.locator('[data-canvas-ready="true"]').waitFor();
}

export async function openEditor(page: Page, base: string, locale?: Locale) {
  await page.goto(
    locale && locale !== "ja" ? `${base}/${locale.toLowerCase()}` : base,
  );
  await waitForCanvas(page);
}

export async function openStoredGraph(page: Page, url: string, raw: string) {
  await page.addInitScript((text) => {
    localStorage.setItem("graph-editor-graph", text);
  }, raw);
  await openEditor(page, url);
}

export async function openCanvasBenchmark(
  browser: Browser,
  graph: GraphModel,
  defaultUrl = "http://127.0.0.1:3123/en",
) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = collectPageErrors(page);
  await openStoredGraph(
    page,
    process.env.BASE_URL ?? defaultUrl,
    JSON.stringify(graph),
  );
  return { page, errors };
}

export function readStoredGraph(page: Page): Promise<GraphModel | null> {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem("graph-editor-graph") ?? "null"),
  );
}

export function waitForStoredGraph(
  page: Page,
  expected: { nodes: number; edges?: number; directed?: boolean },
) {
  return page.waitForFunction(({ nodes, edges, directed }) => {
    const graph: GraphModel | null = JSON.parse(
      localStorage.getItem("graph-editor-graph") ?? "null",
    );
    return (
      graph?.nodes.length === nodes &&
      (edges === undefined || graph.edges.length === edges) &&
      (directed === undefined || graph.settings.directed === directed)
    );
  }, expected);
}

// Keep the DOM node and Cytoscape instance in the page. Get a new handle after navigation.
export function canvasHandle(page: Page) {
  return page.evaluateHandle(() => {
    const container = [...document.querySelectorAll("div")].find(
      (element): element is HTMLDivElement & { _cyreg: { cy: Core } } =>
        "_cyreg" in element,
    );
    if (!container) throw new Error("Could not find the editor canvas");
    // eslint-disable-next-line no-underscore-dangle
    return { container, cy: container._cyreg.cy };
  });
}

export function captureClipboard(page: Page) {
  return page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          Object.assign(window, { copiedExport: text });
        },
      },
    });
  });
}

export function readClipboard(page: Page) {
  return page.evaluate(
    () => (window as unknown as { copiedExport: string }).copiedExport,
  );
}

export function starterPanel(page: Page) {
  const panel = page.locator('[data-editor-panel="starter"]');
  const input = panel.locator('textarea[name="graph-input"]');
  const format = panel.getByRole("combobox", { name: "Format", exact: true });
  const preview = panel.locator('[aria-label="Preview"]');
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  return { panel, input, format, preview, button };
}

export async function openSampleGallery(page: Page, locale: Locale = "en") {
  await waitForCanvas(page);
  const { button } = starterPanel(page);
  const { openStarter, starterUseSample } = messagesByLocale[locale].chrome;
  await button(openStarter).click();
  await button(starterUseSample).click();
}

export async function applySample(page: Page, kind: SampleGraphKind) {
  await page
    .locator(`[data-sample-kind="${kind}"] button[type="submit"]`)
    .click();
  await page
    .locator('[data-editor-panel="starter"]')
    .waitFor({ state: "detached" });
  await waitForCanvas(page);
  await page.locator("button.ge-select-node-hitbox").first().waitFor();
}

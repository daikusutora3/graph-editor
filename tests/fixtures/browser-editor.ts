import type { Core } from "cytoscape";
import type { Page } from "playwright";

export function collectPageErrors(page: Page, errors: string[] = []) {
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

export function waitForCanvas(page: Page) {
  return page.locator('[data-canvas-ready="true"]').waitFor();
}

export async function openStoredGraph(page: Page, url: string, raw: string) {
  await page.addInitScript((text) => {
    localStorage.setItem("graph-editor-graph", text);
  }, raw);
  await page.goto(url);
  await waitForCanvas(page);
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
  return { panel, input, format, preview };
}

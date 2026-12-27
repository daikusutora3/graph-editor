import assert from "node:assert/strict";
import {
  devices,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "playwright";

type ReviewOptions = BrowserContextOptions & {
  input?: "pointer" | "touch";
  theme?: "light" | "dark";
};

export async function createReviewContext(
  browser: Browser,
  { input, theme, ...options }: ReviewOptions,
) {
  const context = await browser.newContext({
    ...(input === "touch" ? devices["Pixel 7"] : {}),
    colorScheme: theme ?? "light",
    ...options,
  });
  if (theme)
    await context.addInitScript(
      (value) => localStorage.setItem("graph-editor-theme", value),
      theme,
    );
  return context;
}

export async function assertFitsViewport(
  page: Page,
  selector: string,
  options: { height?: number; ignoreEmpty?: boolean } = {},
) {
  const findings = await page.locator(selector).evaluateAll(
    (elements, { height, ignoreEmpty }) =>
      elements.flatMap((element) => {
        const r = element.getBoundingClientRect();
        const hasBox = ignoreEmpty
          ? r.width > 0 && r.height > 0
          : element.getClientRects().length > 0;
        if (!hasBox) return [];
        return r.left < -1 ||
          r.right > innerWidth + 1 ||
          r.top < -1 ||
          r.bottom > (height ?? innerHeight) + 1
          ? [
              {
                label:
                  element.getAttribute("aria-label") ?? element.textContent,
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
              },
            ]
          : [];
      }),
    options,
  );
  assert.deepEqual(findings, [], `Controls must fit: ${selector}`);
}

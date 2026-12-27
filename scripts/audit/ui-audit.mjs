import { chromium } from "playwright";
import {
  applySample,
  openEditor,
  openSamplesFromEmptyState,
} from "../../tests/fixtures/browser-editor.ts";
import { createReviewContext } from "../../tests/fixtures/browser-viewport.ts";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

// Playwright serializes this function into the page.
async function auditEditor() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const main = document.querySelector("main [data-layout]");
  if (!main) throw new Error("Editor layout container is missing");
  const findings = new Set();
  const pixel = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  const colors = new Map();
  function rgba(color) {
    if (!colors.has(color)) {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = "#000";
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      colors.set(color, pixel.getImageData(0, 0, 1, 1).data);
    }
    return colors.get(color);
  }
  function luminance([red, green, blue]) {
    const linear = (channel) => {
      const value = channel / 255;
      return value <= 0.03928
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    };
    return (
      0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    );
  }
  function background(element) {
    for (
      let parent = element;
      parent && parent !== document.body;
      parent = parent.parentElement
    ) {
      const color = rgba(getComputedStyle(parent).backgroundColor);
      if (color[3] > 200) return color;
    }
    return rgba(getComputedStyle(document.body).backgroundColor);
  }
  function visibleRects(selector) {
    const entries = [];
    for (const el of main.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (
        r.width > 0 &&
        r.height > 0 &&
        el.offsetParent !== null &&
        getComputedStyle(el).visibility !== "hidden"
      )
        entries.push({ el, r });
    }
    return entries;
  }
  const overlap = (a, b) =>
    a.left < b.right - 1 &&
    b.left < a.right - 1 &&
    a.top < b.bottom - 1 &&
    b.top < a.bottom - 1;
  const label = (el) =>
    (el.getAttribute("aria-label") || el.textContent || el.tagName)
      .trim()
      .slice(0, 24);
  const touchInput =
    /iPhone|iPad|iPod|Android/i.test(
      navigator.platform + " " + navigator.userAgent,
    ) ||
    (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const input = touchInput ? "touch" : "pointer";
  function scan(state) {
    const report = (message) =>
      findings.add(`${input} ${innerWidth} ${state}: ${message}`);
    const minHeight = main.dataset.layout === "mobile" ? 44 : 30;
    const bounds = main.getBoundingClientRect();
    const interactive = visibleRects(
      "button,input,select,textarea,a[href],[role=radio],[role=checkbox],[role=switch],[role=menuitem]",
    );
    for (const { el, r } of interactive) {
      const pointerOnly = el.hasAttribute("data-range-selection-trigger");
      const minWidth = pointerOnly ? 24 : minHeight;
      if (pointerOnly && touchInput)
        report("pointer-only range trigger visible on touch input");
      if (
        el.tagName !== "TEXTAREA" &&
        (r.width < minWidth - 0.1 || r.height < minHeight - 0.1) &&
        !el.closest(
          "[data-edge-node-hitbox],.ge-select-node-hitbox,[class*=cursor-text]",
        )
      )
        report(
          `target too small ${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        );
      if (
        !el.getAttribute("aria-label") &&
        !el.textContent.trim() &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)
      )
        report(`unlabeled control ${el.tagName}`);
    }
    const texts = visibleRects(
      "span,p,h2,kbd,button,a,label,div,output,legend",
    );
    for (const { el } of texts) {
      if (
        el.closest(
          "[data-edge-node-hitbox],[disabled],[aria-disabled='true']",
        ) ||
        ![...el.childNodes].some(
          (n) => n.nodeType === 3 && n.textContent.trim().length > 1,
        )
      )
        continue;
      const cs = getComputedStyle(el);
      const fg = luminance(rgba(cs.color));
      const bg = luminance(background(el));
      const contrast = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      const size = parseFloat(cs.fontSize);
      const bold = parseInt(cs.fontWeight) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      if (contrast < (large ? 3 : 4.5))
        report(`low contrast ${contrast.toFixed(2)} "${label(el)}" ${size}px`);
    }
    const panels = visibleRects(".ge-panel,[data-editor-panel]");
    const modal = (el) => el.closest("[aria-modal='true'],.ge-sheet") !== null;
    for (const [i, { el, r }] of panels.entries()) {
      for (let j = i + 1; j < panels.length; j++) {
        const next = panels[j];
        if (
          el.contains(next.el) ||
          next.el.contains(el) ||
          modal(el) ||
          modal(next.el)
        )
          continue;
        if (overlap(r, next.r))
          report(`overlap ${label(el)} x ${label(next.el)}`);
      }
    }
    for (const { el, r } of panels) {
      if (
        r.right > bounds.right + 1 ||
        r.left < bounds.left - 1 ||
        r.bottom > bounds.bottom + 1 ||
        r.top < bounds.top - 1
      ) {
        const box = [r.left, r.top, r.right, r.bottom].map(Math.round);
        report(`off-screen ${label(el)} [${box.join(",")}]`);
      }
    }
  }
  const mobile = main.dataset.layout === "mobile";
  scan(`${main.dataset.layout} base`);
  const node = main.querySelector(".ge-select-node-hitbox");
  if (node) {
    node.click();
    await wait(300);
    scan("selected");
    document.body.click();
    await wait(100);
  }
  const triggers = mobile ? ["menu"] : ["layouts", "settings"];
  for (const id of [...triggers, "export", "png", "starter", "app"]) {
    const trigger = document.querySelector(
      `[data-editor-panel-trigger="${id}"]`,
    );
    if (!trigger) throw new Error(`Missing panel trigger: ${id}`);
    trigger.click();
    await wait(id === "png" ? 1600 : 400);
    scan(label(trigger));
    document.querySelector("[data-panel-close]")?.click();
    await wait(250);
  }
  const nodes = main.querySelectorAll(".ge-select-node-hitbox").length;
  const panels = main.querySelectorAll(".ge-panel").length;
  const theme = document.documentElement.dataset.theme;
  return [
    `${input} ${innerWidth} ${main.dataset.layout} theme=${theme} nodes=${nodes} panels=${panels}`,
    ...findings,
  ];
}

const browser = await chromium.launch();
const all = [];
try {
  for (const input of ["pointer", "touch"]) {
    for (const width of [
      320, 375, 414, 600, 768, 900, 1100, 1280, 1440, 1920,
    ]) {
      const ctx = await createReviewContext(browser, {
        input,
        viewport: { width, height: 900 },
        locale: "ja-JP",
        theme: process.env.THEME || undefined,
        colorScheme: process.env.THEME === "dark" ? "dark" : "light",
      });
      const page = await ctx.newPage();
      await openEditor(page, BASE_URL, "ja", { waitUntil: "networkidle" });
      await openSamplesFromEmptyState(page, "ja");
      await applySample(page, "cycle");
      await page.waitForTimeout(800);
      const res = await page.evaluate(auditEditor);
      all.push(...res);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
const findings = all.filter((line) => !/ nodes=\d+ panels=\d+$/.test(line));
console.log(JSON.stringify(all, null, 1));
if (findings.length > 0) {
  console.error(`${findings.length} UI audit finding(s)`);
  process.exit(1);
}

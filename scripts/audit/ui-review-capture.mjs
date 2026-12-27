export function capturePrefix({ locale, theme, width, height }) {
  return `${locale}-${theme}-${width}x${height}`;
}

export function captureFilename(record) {
  return `${capturePrefix(record)}-${record.state}.png`;
}

export function hasGeometryFindings({
  offscreen,
  clipped,
  horizontalOverflow,
}) {
  return offscreen.length > 0 || clipped.length > 0 || horizontalOverflow;
}

// Playwright serializes this function by itself into the page.
export function measureEditorGeometry() {
  function outside(elements, bounds) {
    const findings = [];
    for (const element of elements) {
      if (
        !element.getClientRects().length ||
        getComputedStyle(element).visibility === "hidden"
      )
        continue;
      const r = element.getBoundingClientRect();
      // Panels must fit the screen. Scrollable panels can clip controls vertically.
      const overflow = bounds
        ? r.left < bounds.left - 1 || r.right > bounds.right + 1
        : r.left < -1 ||
          r.right > innerWidth + 1 ||
          r.top < -1 ||
          r.bottom > innerHeight + 1;
      if (overflow)
        findings.push({
          label:
            element.getAttribute("aria-label") ??
            element.textContent.slice(0, 40),
          x: Math.round(r.x),
          y: Math.round(r.y),
          width: Math.round(r.width),
          height: Math.round(r.height),
        });
    }
    return findings;
  }

  const panels = document.querySelectorAll(
    "[data-editor-panel],.ge-panel,[role=toolbar]",
  );
  const containers = document.querySelectorAll(
    "[data-editor-panel], [role=toolbar]",
  );
  return {
    layout: document.querySelector("[data-layout]")?.dataset.layout,
    offscreen: outside(panels),
    clipped: [...containers].flatMap((container) =>
      outside(
        container.querySelectorAll(
          "button,input,select,[role=radio],[role=tab]",
        ),
        container.getBoundingClientRect(),
      ),
    ),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
  };
}

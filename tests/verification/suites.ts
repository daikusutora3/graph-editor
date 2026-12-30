const suiteName = (file: string) => file.replace(/\.[^.]+$/, "");

// A named set keeps a focused command available after splitting a suite.
export const suiteSets = new Map<string, string[]>();

function suiteSet(name: string, ...files: [string, ...string[]]) {
  if (suiteSets.has(name)) throw new Error(`Duplicate suite set: ${name}`);
  suiteSets.set(name, files.map(suiteName));
  return files;
}

// Each key is a directory and an @group selector. A tuple preserves an existing short name.
const groups: Record<string, (string | [file: string, name: string])[]> = {
  // Surface a blocked loopback port before starting expensive suites.
  preview: ["static-preview-server.ts"],
  harness: [
    "toolchain.ts",
    "verification-runner.ts",
    "benchmark-results.ts",
    "architecture.mjs",
    "documentation.mjs",
    "ui-review-report.mjs",
    ["privacy-check.ts", "privacy"],
    "privacy-git.ts",
  ],
  core: [
    ["graph-core.ts", "core"],
    "integrity.ts",
    "graph-serialization.ts",
    "node-id-contracts.ts",
    "geometry-contracts.ts",
  ],
  state: [
    ...suiteSet(
      "editor",
      "editor-layout-actions.ts",
      "editor-shortcuts.ts",
      "editor-shortcut-hook.mjs",
      "editor-commands.ts",
      "editor-shortcut-actions.ts",
    ),
    "selection-pruning.ts",
    "selection-color-actions.ts",
    "history-clipboard.ts",
    "chrome-subscriptions.ts",
    "storage.ts",
    "storage-notifications.ts",
    "autosave.ts",
    "example-sessions.ts",
  ],
  compute: [
    "wasm-runtime.ts",
    ...suiteSet(
      "wasm-worker",
      "worker-protocol.ts",
      "worker-runtime.ts",
      "worker-client-lifecycle.ts",
      "worker-client-recovery.ts",
      "worker-client-invalid.ts",
      "worker-routing-delta.ts",
    ),
    "worker-lanes.ts",
    "worker-cancellation.ts",
    "wasm-layouts.ts",
    "wasm-overlaps.ts",
    "wasm-routing.ts",
    "wasm-routing-collisions.ts",
    "wasm-interactive-routing.ts",
    "wasm-projected-obstacles.ts",
    "wasm-import.ts",
  ],
  layout: [
    "layouts.ts",
    "layout-topology.ts",
    "overlaps.ts",
    "overlap-boundary.ts",
  ],
  routing: [
    ...suiteSet(
      "edge-routing",
      "route-continuity.ts",
      "route-obstacles.ts",
      "route-manual.ts",
      "route-loops.ts",
      "route-work.ts",
      "route-labels.ts",
    ),
    "routing-node-height.ts",
    "loop-preparation.ts",
    "routing-hook-lifecycle.mjs",
    "routing-collision-reuse.mjs",
    "routing-parallel-spacing.mjs",
  ],
  canvas: [
    ...suiteSet(
      "cytoscape",
      "cytoscape-elements.ts",
      "cytoscape-routing.ts",
      "cytoscape-hitboxes.ts",
      "cytoscape-appearance.ts",
    ),
    "cytoscape-ids.ts",
    ["canvas-logic.ts", "canvas"],
    "canvas-coordinates.ts",
    ...suiteSet(
      "canvas-rendering",
      "canvas-hitbox-updates.ts",
      "canvas-hitbox-geometry.ts",
      "canvas-render-geometry.ts",
      "canvas-paint.ts",
    ),
    "canvas-lifecycle.mjs",
    "canvas-provider.mjs",
    "drag-preview.mjs",
    ...suiteSet(
      "canvas-resize",
      "canvas-repaint.mjs",
      "canvas-viewport-fit.mjs",
      "canvas-resize-lifecycle.mjs",
    ),
    "canvas-view.ts",
    "canvas-hit-areas.ts",
    "canvas-gestures.ts",
    "range-selection-preview.ts",
    "node-creation.tsx",
    "edge-native-activation.mjs",
    "selection-editing.mjs",
  ],
  ui: [
    "shortcut-targets.ts",
    "focus-navigation.ts",
    "design-contrast.ts",
    "design-system.ts",
    "ui-control-contracts.tsx",
    "ui-control-accessibility.tsx",
    "mobile-toolbar-menu.tsx",
    "chrome-bounds.mjs",
    "clear-confirmation.mjs",
    "panel-dismissal.mjs",
    "tooltip-position.ts",
    "tooltip-layer.mjs",
    "hint-idle.mjs",
    "integrity-feedback.tsx",
  ],
  io: [
    "screenshot-lifecycle.mjs",
    ...suiteSet(
      "io",
      "import-source-contracts.ts",
      "export-roundtrip.ts",
      "import-detection.ts",
      "import-validation.ts",
      "import-limits.ts",
      "matrix-import.ts",
    ),
    "import-text-contracts.ts",
    "import-source-reuse.mjs",
    "starter-import-guard.mjs",
    "starter-file-read.ts",
    "starter-input-ui.tsx",
    "png-dimension-input.mjs",
    "screenshot.ts",
    "image-export.ts",
  ],
  tikz: [
    "tikz.ts",
    "tikz-parse.ts",
    "tikz-update.ts",
    "tikz-merge.ts",
    "tikz-random.ts",
    "tikz-lines.ts",
    "tikz-session.ts",
    "tikz-loading.mjs",
    "tikz-hook.mjs",
    "tikz-entry-ui.tsx",
    "tikz-touch.ts",
    "import-tikz.ts",
  ],
  samples: [
    ...suiteSet(
      "samples",
      "sample-catalog.ts",
      "sample-embeddings.ts",
      "sample-sizing.ts",
    ),
    "sample-gallery-load.mjs",
    "sample-gallery-boundary.mjs",
    "sample-gallery-controls.mjs",
    ...suiteSet(
      "sample-preview",
      "sample-preview-bounds.ts",
      "sample-preview-fit.ts",
      "sample-preview-paths.ts",
      "sample-preview-paint.ts",
    ),
    "sample-parameters.ts",
    "algorithmic-samples.ts",
  ],
  webmcp: [
    "webmcp-loading.mjs",
    "webmcp-registration.ts",
    ...suiteSet(
      "webmcp",
      "webmcp-graph.ts",
      "webmcp-editing.ts",
      "webmcp-settings.ts",
      "webmcp-history.ts",
    ),
    "webmcp-batch.ts",
    "webmcp-large.ts",
    "webmcp-selected-targets.ts",
    "webmcp-incident.ts",
    "webmcp-add-elements.ts",
    "webmcp-workflows.ts",
    "webmcp-filters.ts",
    "webmcp-filter-batch.ts",
    "webmcp-filter-delete.ts",
    "webmcp-filter-arrange-reverse.ts",
    "webmcp-filter-selection.ts",
    "webmcp-relative-layout.ts",
  ],
  content: [
    "localized-routes.ts",
    ["guide-content.ts", "guide"],
    "content-header-resize.mjs",
    "reading-position.mjs",
    "article-content.ts",
    "article-pages.tsx",
    ["i18n-literals.ts", "i18n"],
    "locale-preferences.mjs",
  ],
};

export const suites = Object.entries(groups).flatMap(([group, files]) =>
  files.map((entry) => {
    const [file, name] =
      typeof entry === "string" ? [entry, suiteName(entry)] : entry;
    return { group, name, path: `tests/verification/${group}/${file}` };
  }),
);

// These modules are imported by suites or run separately after the static build.
const supportFiles = ["assertions.ts", "release.ts", "run-all.ts", "suites.ts"];

export function checkInventory(files: string[], registered = suites) {
  const names = new Set<string>();
  const paths = new Set(
    supportFiles.map((file) => `tests/verification/${file}`),
  );
  for (const { name, path } of registered) {
    if (names.has(name) || suiteSets.has(name))
      throw new Error(`Duplicate suite name: ${name}`);
    if (paths.has(path))
      throw new Error(`Duplicate verification file: ${path}`);
    names.add(name);
    paths.add(path);
  }
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    if (!paths.delete(`tests/verification/${file.replaceAll("\\", "/")}`)) {
      throw new Error(
        `Unregistered file: ${file}. Add it to a group or supportFiles in tests/verification/suites.ts.`,
      );
    }
  }
  if (paths.size)
    throw new Error(
      `Missing files: ${[...paths].join(", ")}. Check tests/verification/suites.ts.`,
    );
}

export function selectSuites(args: string[]) {
  const selectors = args.filter((arg) => arg !== "--list" && arg !== "--json");
  if (!selectors.length) return suites;
  const requested = new Set(
    selectors.flatMap((selector) => suiteSets.get(selector) ?? [selector]),
  );
  const matches = suites.filter(
    ({ group, name }) => requested.has(`@${group}`) || requested.has(name),
  );
  for (const { group, name } of matches) {
    requested.delete(`@${group}`);
    requested.delete(name);
  }
  if (requested.size) {
    throw new Error(
      `Unknown suite or group: ${[...requested].join(", ")}. Use bun run test --help for sets and --list for individual suites.`,
    );
  }
  return matches;
}

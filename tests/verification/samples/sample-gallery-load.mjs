import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mock } from "bun:test";
import { plugin } from "bun";
import * as React from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { createStore } from "jotai/vanilla";

const scenario = process.argv
  .find((argument) => argument.startsWith("--scenario="))
  ?.slice(11);
const scenarios = [
  "idle",
  "paste",
  "export",
  "png",
  "tikz",
  "tikz-reject",
  "paste-reject",
  "reject",
  "success",
];
if (!scenario) {
  for (const value of scenarios) {
    const result = spawnSync(
      "bun",
      ["run", import.meta.filename, `--scenario=${value}`],
      { stdio: "inherit" },
    );
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  console.log(
    "File panels, TikZ and sample gallery passed (startup isolation, controlled import failures and healthy lazy renders)",
  );
  process.exit(0);
}
assert(scenarios.includes(scenario));
const gallery = scenario === "reject" || scenario === "success";
const tikz = scenario.startsWith("tikz");
const failure = scenario.endsWith("reject");

const originalUseState = React.useState;
const originalLazy = React.lazy;
const effects = [];
let lazyImports = 0;
mock.module("react", () => ({
  ...React,
  useState: (initial) =>
    originalUseState(initial === "paste" && gallery ? "sample" : initial),
  useEffect: (effect) => effects.push(effect),
  lazy: (load) =>
    originalLazy(() => {
      lazyImports++;
      return load();
    }),
}));

mock.module("@/components/ui/TooltipLayer.tsx", () => ({
  TooltipLayer: () => null,
}));
const controlledError = new Error("Controlled panel module load failure");
let rejectLoad;
let galleryLoads = 0;
let galleryMessages = 0;
let filePanelLoads = 0;
let dockLoads = 0;
let fieldLoads = 0;
const gate = failure
  ? new Promise((_, reject) => {
      rejectLoad = reject;
    })
  : null;
plugin({
  name: "detect-panel-imports",
  setup(build) {
    build.onLoad({ filter: /\/sample-messages\.ts$/ }, () => {
      galleryMessages++;
    });
    build.onLoad({ filter: /SampleGalleryPane\.tsx$/ }, async () => {
      galleryLoads++;
      if (scenario === "reject") await gate;
    });
    build.onLoad({ filter: /\/FilePanels\.tsx$/ }, async () => {
      filePanelLoads++;
      if (scenario === "paste-reject") await gate;
    });
    build.onLoad({ filter: /\/TikzDock\.tsx$/ }, async () => {
      dockLoads++;
      if (scenario === "tikz-reject") await gate;
    });
    build.onLoad({ filter: /\/TikzField\.tsx$/ }, () => {
      fieldLoads++;
    });
  },
});
const localStorage = new Map();
const media = {
  matches: false,
  addEventListener() {},
  removeEventListener() {},
};
Object.assign(globalThis, {
  HTMLElement: EventTarget,
  window: {
    localStorage: {
      getItem: (key) => localStorage.get(key) ?? null,
      setItem: (key, value) => localStorage.set(key, value),
      removeItem: (key) => localStorage.delete(key),
    },
    matchMedia: () => media,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 1,
    clearTimeout() {},
  },
  document: {
    title: "test",
    documentElement: { dataset: {}, style: {} },
    addEventListener() {},
    removeEventListener() {},
  },
  navigator: { platform: "test", userAgent: "test", maxTouchPoints: 0 },
});

const { Provider } = await import("jotai");
const { I18nProvider } =
  await import("@/features/graph-editor/i18n/I18nProvider.tsx");
const { GraphCanvasProvider } =
  await import("@/features/graph-editor/canvas/GraphCanvasProvider.tsx");
const { EditorChrome } =
  await import("@/features/graph-editor/ui/chrome/EditorChrome.tsx");
const { editorPanelAtom, editorViewAtom } =
  await import("@/features/graph-editor/shell/state/editor-atoms.ts");
const store = createStore();
if (tikz) store.set(editorViewAtom, "tikz");
else if (scenario !== "idle")
  store.set(
    editorPanelAtom,
    scenario === "export" || scenario === "png" ? scenario : "starter",
  );
const unhandled = [];
const renderErrors = [];
const listener = (error) => unhandled.push(error);
process.on("unhandledRejection", listener);
const cleanups = [];
try {
  const tree = React.createElement(
    Provider,
    { store },
    React.createElement(
      I18nProvider,
      { initialLocale: "en" },
      React.createElement(
        GraphCanvasProvider,
        null,
        React.createElement(EditorChrome),
      ),
    ),
  );
  const stream = await renderToReadableStream(tree, {
    onError: (error) => {
      renderErrors.push(error);
    },
  });
  for (const effect of effects) {
    const cleanup = effect();
    if (typeof cleanup === "function") cleanups.push(cleanup);
  }
  if (failure) rejectLoad(controlledError);
  const html = await new Response(stream).text();
  await new Promise((resolve) => setTimeout(resolve, 20));
  console.log(
    JSON.stringify({
      scenario,
      lazyImports,
      renderErrors: renderErrors.length,
      unhandled: unhandled.length,
    }),
  );
  assert.equal(
    lazyImports,
    scenario === "idle" ? 0 : 1,
    "only the requested panel loads",
  );
  assert.equal(
    galleryLoads,
    Number(gallery),
    "the gallery loads only in the sample view",
  );
  assert.equal(
    galleryMessages,
    Number(scenario === "success"),
    "only the opened gallery loads sample translations",
  );
  assert.equal(
    filePanelLoads,
    Number(!gallery && !tikz && scenario !== "idle"),
    "the editor, TikZ and sample view skip the file panels",
  );
  assert.equal(dockLoads, Number(tikz), "only the TikZ view loads the dock");
  assert.equal(fieldLoads, Number(scenario === "tikz"));
  if (tikz)
    assert(html.includes('data-editor-dock=""'), "the dock keeps its space");
  assert.equal(
    unhandled.length,
    0,
    "Panel loading must not create an unhandled import rejection",
  );
  if (failure) {
    assert(
      html.includes(gallery ? "Loading samples" : 'aria-busy="true"'),
      "Suspense retains the panel fallback",
    );
    assert.equal(
      renderErrors.length,
      1,
      "The rejected module reaches React's render error path",
    );
    assert.equal(renderErrors[0], controlledError);
  } else if (scenario === "idle") {
    assert.equal(renderErrors.length, 0);
    assert(!html.includes("data-editor-panel="));
  } else if (scenario === "export" || scenario === "png") {
    assert.equal(renderErrors.length, 0);
    assert(html.includes(`data-editor-panel="${scenario}"`));
    assert(html.includes("<select") || html.includes("<input"));
  } else if (scenario === "tikz") {
    assert.equal(renderErrors.length, 0);
    assert(html.includes("<textarea") && html.includes("TikZ code"));
  } else if (scenario === "paste") {
    assert.equal(renderErrors.length, 0);
    assert(
      html.includes("<textarea") && !html.includes("data-sample-kind"),
      "paste opens without sample cards",
    );
  } else {
    assert.equal(renderErrors.length, 0);
    assert(
      html.includes("Search by name or algorithm") &&
        html.includes("data-sample-kind"),
      "Healthy lazy loading renders the actual gallery and its cards",
    );
    const card = html.match(
      /<form[^>]*data-sample-kind="path".*?<\/form>/s,
    )?.[0];
    const { sampleMessagesByLocale } =
      await import("@/features/graph-editor/i18n/sample-messages");
    const { title, subtitle } = sampleMessagesByLocale.en.item.path ?? {};
    for (const text of [title, subtitle].filter(Boolean))
      assert(card?.includes(text), `the path card shows "${text}"`);
    assert(title ?? subtitle, "the path sample has a name to check");
  }
  if (scenario === "success" || scenario === "paste" || scenario === "tikz") {
    // A static render would show only the fallback if the module suspended again.
    const reopened = renderToStaticMarkup(tree);
    assert(
      reopened.includes(gallery ? "data-sample-kind=" : "<textarea"),
      "Reopening a loaded panel renders its body synchronously",
    );
    assert.equal(lazyImports, 1, "Reopening does not start another import");
  }
} finally {
  cleanups.reverse().forEach((cleanup) => cleanup());
  process.off("unhandledRejection", listener);
}

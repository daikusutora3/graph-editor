import assert from "node:assert/strict";
import { createStore, Provider } from "jotai";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { downloadGraphText } from "@/features/graph-editor/adapters/browser/file-actions";
import { editorViewAtom } from "@/features/graph-editor/shell/state/editor-atoms";
import {
  createEdge,
  createEmptyGraphModel,
  createNode,
} from "@/features/graph-editor/core/graph/graph-factory";
import { computeEdgeRouting } from "@/features/graph-editor/core/layout/edge-routing";
import { I18nProvider } from "@/features/graph-editor/i18n/I18nProvider";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/locale";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { tikzCopy } from "@/features/graph-editor/i18n/tikz-copy";
import { parseTikz } from "@/features/graph-editor/io/tikz/tikz-parse";
import {
  TIKZ_PREAMBLE,
  generatedTikzOutput,
  tikzOutput,
  tikzSetupEnd,
} from "@/features/graph-editor/io/tikz/tikz-output";
import {
  commitGraphAtom,
  graphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  applyTikzDraftAtom,
  syncTikzAtom,
  tikzCurrentTextAtom,
  tikzSessionAtom,
  tikzTextAtom,
  typeTikzAtom,
} from "@/features/graph-editor/shell/state/tikz-atoms";
import {
  DesktopTopRow,
  MobileBottomBar,
  MobileTopRow,
} from "@/features/graph-editor/ui/chrome/EditorToolbar";
import {
  DeferredTikzDock,
  preloadTikzDock,
} from "@/features/graph-editor/ui/tikz/DeferredTikzDock";
import { TikzSymbols } from "@/features/graph-editor/ui/tikz/TikzSymbols";
import { ExportPanelBody } from "@/features/graph-editor/ui/panels/ExportPanel";
import { UnfinishedTikzButton } from "@/features/graph-editor/ui/tikz/UnfinishedTikzButton";

const store = createStore();
const ignore = () => {};

function show(locale: Locale, view: ReactNode) {
  return renderToStaticMarkup(
    <Provider store={store}>
      <I18nProvider initialLocale={locale}>{view}</I18nProvider>
    </Provider>,
  );
}

function names(markup: string) {
  return [...markup.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)].map(
    ([, attributes, content]) =>
      attributes!.match(/\saria-label="([^"]*)"/)?.[1] ??
      content!.replace(/<[^>]+>/g, ""),
  );
}

const toolbar = {
  platform: "other",
  mode: "select",
  panel: null,
  theme: "light",
  onModeChange: ignore,
  onOpenStarter: ignore,
  onTogglePanel: ignore,
  onToggleTheme: ignore,
} satisfies Omit<ComponentProps<typeof DesktopTopRow>, "wide">;

const unfinishedButtons = (locale: Locale) =>
  [true, false].map((mobile) =>
    names(
      show(locale, <UnfinishedTikzButton mobile={mobile} onOpen={ignore} />),
    ),
  );
const nothing = [[], []];
await preloadTikzDock();
const dock = (locale: Locale, mobile = false) =>
  show(
    locale,
    <DeferredTikzDock
      mobile={mobile}
      graphTab={mobile && store.get(editorViewAtom) === "tikz-graph"}
      onClose={ignore}
      onFileError={ignore}
    />,
  );

for (const locale of SUPPORTED_LOCALES) {
  const messages = messagesByLocale[locale];
  const copy = tikzCopy[locale];
  assert(
    !show(
      locale,
      <>
        <DesktopTopRow {...toolbar} wide />
        <DesktopTopRow {...toolbar} wide={false} />
        <MobileTopRow {...toolbar} />
        <MobileBottomBar {...toolbar} />
      </>,
    ).includes("TikZ"),
    `${locale}: few people write TikZ, so no toolbar offers it`,
  );
  assert.deepEqual(unfinishedButtons(locale), nothing);

  assert.equal(store.get(tikzCurrentTextAtom), null);
  assert.equal(dock(locale).match(/<button[^>]+ disabled=""/g)?.length, 2);
  assert.deepEqual(
    names(dock(locale)),
    [
      messages.chrome.saveAs("tex"),
      copy.copy,
      messages.common.close,
      copy.wrap,
    ],
    `${locale}: the code can be saved, copied and wrapped from the dock`,
  );
  assert.deepEqual(
    names(dock(locale, true)),
    [
      `${copy.view}: ${copy.graph}`,
      `${copy.view}: ${copy.title}`,
      messages.toolbar.undo,
      messages.toolbar.redo,
      copy.wrap,
      messages.common.close,
      messages.chrome.saveAs("tex"),
      copy.copy,
    ],
    `${locale}: phone tabs and editing controls precede the footer actions`,
  );
  const symbols = show(
    locale,
    <TikzSymbols onDone={ignore} onInsert={ignore} />,
  );
  assert(symbols.includes(copy.symbols));
  assert.deepEqual(names(symbols), [
    "\\",
    "{}",
    "()",
    "[]",
    ";",
    "--",
    copy.done,
  ]);
}

// The rest of the test is about text that somebody has typed.
Object.assign(globalThis, {
  window: {
    localStorage: { getItem: () => null },
    addEventListener: ignore,
    setTimeout: () => 0,
    clearTimeout: ignore,
  },
  document: { addEventListener: ignore },
});
store.set(commitGraphAtom, {
  ...createEmptyGraphModel(),
  nodes: ["A", "B"].map((id, order) =>
    createNode({ id, label: id, order, x: order * 120 }),
  ),
  edges: [createEdge({ id: "e", source: "A", target: "B" })],
});
const graph = store.get(graphAtom);
const routes = computeEdgeRouting(graph, { mode: "simple" });
const { signal } = new AbortController();
await store.set(syncTikzAtom, { graph, routes }, signal);
const text = store.get(tikzTextAtom);
assert(text);
assert(dock("ja").includes(tikzCopy.ja.applied));
assert(dock("ja").includes('wrap="soft"'));
assert(dock("ja").includes('aria-keyshortcuts="Control+S Meta+S"'));
const picture = parseTikz(text);
const output = tikzOutput(picture);
assert.deepEqual(output, generatedTikzOutput(text));
assert(output.generated);
assert(output.figure.startsWith("\\begin{tikzpicture}"));
assert(output.figure.endsWith("\\end{tikzpicture}"));
assert.equal(tikzSetupEnd(picture), text.indexOf("  \\node"));
assert.equal(
  TIKZ_PREAMBLE,
  "\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}",
);
const crlf = text.replaceAll("\n", "\r\n");
assert.equal(tikzSetupEnd(parseTikz(crlf)), crlf.indexOf("  \\node"));
for (const locale of SUPPORTED_LOCALES) {
  const copy = tikzCopy[locale];
  const desktop = dock(locale);
  assert(names(desktop).includes(copy.showSetup(9)));
  assert(desktop.includes(copy.resize));
  assert(!dock(locale, true).includes(copy.resize));
  const panel = show(
    locale,
    <ExportPanelBody
      exportFormat="tikz"
      exportText={output.figure}
      output={output}
      pending={false}
      hidePreview
      onExportFormatChange={ignore}
    />,
  );
  assert(names(panel).includes(copy.preamble));
  assert(
    !panel.includes("\\begin{tikzpicture}"),
    "do not repeat the visible code",
  );
}
const bare = "\\node (a) at (0,0) {図};";
assert.equal(tikzOutput(parseTikz(bare)).figure, bare);
const firstFigure =
  "\\begin {tikzpicture}\r\n% \\end{tikzpicture}\r\n" +
  bare +
  "\r\n\\end {tikzpicture}";
const manuscript = [
  "% \\begin{tikzpicture} commented out",
  "\\documentclass{article}",
  "\\begin{document}",
  "本文の前半",
  firstFigure,
  "本文の後半",
  output.figure,
  "\\end{document}",
].join("\r\n");
assert.deepEqual(tikzOutput(parseTikz(manuscript)), {
  figure: firstFigure,
  document: true,
  generated: false,
});
for (const source of [
  manuscript,
  text.replace("\\begin", "\\newcommand{\\myname}{A}\n\\begin"),
  text.replace("\\definecolor", "% my comment\n  \\definecolor"),
  text + output.figure,
])
  assert.equal(tikzSetupEnd(parseTikz(source)), 0, "keep user code visible");

async function type(next: string) {
  store.set(typeTikzAtom, next, store.get(tikzTextAtom)!);
  const whileTyping = unfinishedButtons("ja");
  if (store.get(tikzSessionAtom)?.draft)
    assert(dock("ja").includes(tikzCopy.ja.applying));
  await store.set(
    applyTikzDraftAtom,
    {
      routeGraph: () => Promise.resolve(routes),
      adoptRoutes: ignore,
      whenReleased: () => Promise.resolve(),
    },
    signal,
  );
  return whileTyping;
}

assert.deepEqual(unfinishedButtons("ja"), nothing, "a text alone needs none");
assert.deepEqual(
  await type(`% A comment\n${text}`),
  nothing,
  "nor does text that nobody has read yet",
);
assert.deepEqual(
  unfinishedButtons("ja"),
  nothing,
  "nor does text that the drawing follows",
);
const commented = store.get(tikzTextAtom)!;
const unfinished = commented.replace("{A};", "{A}");
assert.notEqual(unfinished, commented);
await type(unfinished);
for (const locale of SUPPORTED_LOCALES) {
  const rendered = dock(locale);
  assert(rendered.includes(tikzCopy[locale].draft));
  store.set(editorViewAtom, "tikz-graph");
  const drawing = dock(locale, true);
  assert(drawing.includes("data-tikz-graph-toolbar"));
  assert(drawing.includes(tikzCopy[locale].unapplied));
  assert(
    !names(drawing).includes(messagesByLocale[locale].toolbar.undo),
    "do not duplicate canvas history",
  );
  store.set(editorViewAtom, "tikz");
  const phone = dock(locale, true);
  assert(!phone.includes("data-tikz-graph-toolbar"));
  assert(names(phone).includes(tikzCopy[locale].copyDraft));
  assert(names(phone).includes(tikzCopy[locale].saveDraft));
  assert.equal(
    store.get(tikzCurrentTextAtom),
    unfinished,
    "switching tabs preserves the draft",
  );
  assert(names(rendered).includes(tikzCopy[locale].saveDraft));
  assert(names(rendered).includes(tikzCopy[locale].copyDraft));
  assert(!rendered.includes(tikzCopy[locale].applied));
  assert(rendered.includes('aria-invalid="true"'));
  assert(rendered.includes('data-tikz-lines="error"'));
  assert(!rendered.includes('disabled=""'));
  assert.deepEqual(
    unfinishedButtons(locale),
    [[tikzCopy[locale].unfinished], [tikzCopy[locale].unfinished]],
    `${locale}: text that the drawing cannot follow stays within reach`,
  );
}

// Saving in the dock keeps unfinished edits. Export still uses the drawing.
assert.equal(store.get(tikzSessionAtom)?.document.picture.text, commented);
const draft = store.get(tikzCurrentTextAtom);
assert.equal(draft, unfinished);
const link = { href: "", download: "", click: ignore, remove: ignore };
Object.assign(document, {
  createElement: () => link,
  body: { appendChild: ignore },
});
downloadGraphText(draft, "tikz");
assert.match(link.download, /\.tex$/);
const saved = await fetch(link.href);
assert.match(saved.headers.get("content-type") ?? "", /application\/x-tex/);
assert.equal(await saved.text(), unfinished);
URL.revokeObjectURL(link.href);

await type(commented);
assert.deepEqual(unfinishedButtons("ja"), nothing, "until it can be read");

await type(manuscript);
assert.equal(store.get(tikzCurrentTextAtom), manuscript);
for (const locale of SUPPORTED_LOCALES) {
  const actions = names(dock(locale));
  assert(actions.includes(tikzCopy[locale].saveDocument));
  assert(actions.includes(tikzCopy[locale].copy));
  assert(
    dock(locale, true).includes(`>${tikzCopy[locale].saveDocument}</button>`),
    "phones show the full save destination",
  );
}

await type(
  commented.replace(
    "\\end{tikzpicture}",
    "\\draw (0,0) grid (2,2);\n\\draw (1,1) circle (1);\n\\end{tikzpicture}",
  ),
);
for (const locale of SUPPORTED_LOCALES) {
  const rendered = dock(locale);
  const copy = tikzCopy[locale];
  assert(rendered.includes(copy.partial));
  assert(rendered.includes(copy.notice["not-drawn"]));
  assert(rendered.includes(copy.next + " (1/2)"));
  assert(!rendered.includes('aria-invalid="true"'));
}
await type("\n".repeat(9000) + commented);
assert(dock("ja").includes('wrap="off"'));
assert(
  !names(dock("ja")).includes(tikzCopy.ja.wrap),
  "large inputs use the compact gutter",
);
store.set(commitGraphAtom, createEmptyGraphModel());
assert.equal(
  store.get(tikzCurrentTextAtom),
  null,
  "waiting for the new graph must not offer the previous text",
);

console.log("TikZ stays out of the way of drawing in every locale");

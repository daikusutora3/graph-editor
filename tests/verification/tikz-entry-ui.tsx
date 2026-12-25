import assert from "node:assert/strict";
import { createStore, Provider } from "jotai";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  createEdge,
  createEmptyGraphModel,
  createNode,
} from "../../features/graph-editor/core/graph/graph-factory";
import { computeEdgeRouting } from "../../features/graph-editor/core/layout/edge-routing";
import { I18nProvider } from "../../features/graph-editor/i18n/I18nProvider";
import {
  SUPPORTED_LOCALES,
  type Locale,
} from "../../features/graph-editor/i18n/locale";
import { messagesByLocale } from "../../features/graph-editor/i18n/messages";
import { tikzCopy } from "../../features/graph-editor/i18n/tikz-copy";
import {
  commitGraphAtom,
  graphAtom,
} from "../../features/graph-editor/shell/state/graph-atoms";
import {
  applyTikzDraftAtom,
  syncTikzAtom,
  tikzTextAtom,
  typeTikzAtom,
} from "../../features/graph-editor/shell/state/tikz-atoms";
import {
  DesktopTopRow,
  MobileBottomBar,
  MobileTopRow,
} from "../../features/graph-editor/ui/chrome/EditorToolbar";
import { TikzDockHeader } from "../../features/graph-editor/ui/tikz/TikzDockHeader";
import { UnfinishedTikzButton } from "../../features/graph-editor/ui/tikz/UnfinishedTikzButton";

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
  canRedo: true,
  canUndo: true,
  mode: "select",
  panel: null,
  theme: "light",
  onModeChange: ignore,
  onOpenStarter: ignore,
  onRedo: ignore,
  onTogglePanel: ignore,
  onToggleTheme: ignore,
  onUndo: ignore,
} satisfies Omit<ComponentProps<typeof DesktopTopRow>, "wide">;

const unfinishedButtons = (locale: Locale) =>
  [true, false].map((mobile) =>
    names(
      show(locale, <UnfinishedTikzButton mobile={mobile} onOpen={ignore} />),
    ),
  );
const nothing = [[], []];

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

  const header = (mobile: boolean) =>
    show(
      locale,
      <TikzDockHeader mobile={mobile} onClose={ignore} onCopyFailed={ignore} />,
    );
  assert.deepEqual(
    names(header(false)),
    [copy.copy, messages.common.close],
    `${locale}: the code is copied and closed from its own header`,
  );
  assert.deepEqual(
    names(header(true)),
    [
      messages.toolbar.undo,
      messages.toolbar.redo,
      copy.copy,
      messages.common.close,
    ],
    `${locale}: on phones the header stands in for the bar that is hidden`,
  );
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

async function type(next: string) {
  store.set(typeTikzAtom, next, store.get(tikzTextAtom)!);
  const whileTyping = unfinishedButtons("ja");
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
for (const locale of SUPPORTED_LOCALES)
  assert.deepEqual(
    unfinishedButtons(locale),
    [[tikzCopy[locale].unfinished], [tikzCopy[locale].unfinished]],
    `${locale}: text that the drawing cannot follow stays within reach`,
  );
await type(commented);
assert.deepEqual(unfinishedButtons("ja"), nothing, "until it can be read");

console.log("TikZ stays out of the way of drawing in every locale");

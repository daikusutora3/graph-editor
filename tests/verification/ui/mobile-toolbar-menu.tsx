import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

import { GraphContextMenu } from "@/features/graph-editor/canvas/GraphContextMenu";
import { describeSelection } from "@/features/graph-editor/canvas/selection-actions";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { contentNavigationCopy } from "@/lib/content-navigation";
import { appGuidePaths, articleIndexPaths } from "@/lib/site-paths";
import { I18nProvider } from "@/features/graph-editor/i18n/I18nProvider";
import { SUPPORTED_LOCALES } from "@/lib/locale";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import {
  DesktopTopRow,
  MobileBottomBar,
} from "@/features/graph-editor/ui/chrome/EditorToolbar";
import { AppMenuPanel } from "@/features/graph-editor/ui/panels/AppMenuPanel";
import { ShortcutsPanel } from "@/features/graph-editor/ui/panels/ShortcutsPanel";
import { horizontalPair } from "@/tests/fixtures/editor-graph";

const elements = (markup: string) =>
  [...markup.matchAll(/<(a|button)\b[^>]*>.*?<\/\1>/g)].map(
    (match) => match[0],
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");
const graph = {
  ...createEmptyGraphModel(),
  nodes: horizontalPair(100, ["A", ""]),
};

for (const locale of SUPPORTED_LOCALES) {
  const messages = messagesByLocale[locale];
  const toolbar = renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <MobileBottomBar
        platform="touch"
        mode="node"
        panel={null}
        onModeChange={() => {}}
        onTogglePanel={() => {}}
      />
    </I18nProvider>,
  );
  assert(
    !toolbar.includes("data-range-selection-trigger"),
    `${locale}: touch leaves out the keyboard range menu`,
  );
  assert(toolbar.includes(`data-tooltip="${messages.toolbar.undo}"`));
  const buttons = elements(toolbar);
  for (const mode of ["select", "node", "edge"] as const) {
    const label = messages.toolbar.modes[mode].label;
    const button = buttons.find((markup) =>
      markup.includes(`aria-label="${label}"`),
    );
    assert(button, `${locale}: ${mode} remains an accessible action`);
    assert.equal(
      text(button),
      label,
      `${locale}: ${mode} has a visible translated label`,
    );
    assert(
      button.includes(`aria-pressed="${mode === "node"}"`),
      `${locale}: visible captions preserve the selected mode`,
    );
  }

  for (const label of [
    messages.toolbar.undo,
    messages.toolbar.redo,
    messages.chrome.menu,
  ]) {
    const button = buttons.find((markup) =>
      markup.includes(`aria-label="${label}"`),
    );
    assert.equal(
      button && text(button),
      label,
      `${locale}: touch bars label every button, as tooltips never appear`,
    );
  }

  const topRow = renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <DesktopTopRow
        platform="other"
        mode="select"
        panel={null}
        theme="light"
        wide={false}
        onModeChange={() => {}}
        onOpenStarter={() => {}}
        onTogglePanel={() => {}}
        onToggleTheme={() => {}}
      />
    </I18nProvider>,
  );
  assert(
    topRow.includes("data-range-selection-trigger"),
    `${locale}: pointer devices retain the range menu`,
  );
  assert(
    topRow.includes(`data-tooltip="${messages.toolbar.redo} (Ctrl+Shift+Z)"`),
  );
  assert.deepEqual(
    elements(topRow).map(text).filter(Boolean),
    [
      messages.app.title,
      messages.toolbar.modes.select.label,
      messages.toolbar.modes.node.label,
      messages.toolbar.modes.edge.label,
      messages.toolbar.undo,
      messages.toolbar.redo,
      messages.chrome.layouts,
      messages.chrome.settings,
      messages.chrome.theme,
      messages.chrome.load,
      messages.chrome.export,
      messages.chrome.pngShort,
    ],
    `${locale}: medium-width bars name every action below its icon`,
  );
  const stacked = elements(topRow).filter((button) =>
    button.includes("flex-col"),
  );
  assert.equal(stacked.length, 11);
  for (const button of stacked) {
    assert(
      button.includes("min-w-[44px]"),
      `${locale}: icon-only buttons retain a 44px minimum when text grows`,
    );
    assert.match(
      button,
      /<span class="[^"]*@max-\[[^\]]+\]\/(?:editor|top-toolbar):hidden/,
      `${locale}: all compact captions can yield space at large text sizes`,
    );
    assert.match(button, /aria-label="[^"]+"/);
  }

  const menu = renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <AppMenuPanel onEditTikz={() => {}} onOpenShortcuts={() => {}} />
    </I18nProvider>,
  );
  const items = elements(menu);
  const names = items.map((item) =>
    text(item.replace(/<kbd\b.*?<\/kbd>/g, "")),
  );
  assert.deepEqual(
    names,
    [
      messages.chrome.shortcutItems.tikz,
      messages.appMenu.guide,
      contentNavigationCopy[locale].articles,
      messages.chrome.shortcuts,
      messages.appMenu.github,
      messages.appMenu.reportIssue,
      messages.appMenu.shareOnX,
    ],
    `${locale}: help and learning precede project and sharing links`,
  );
  assert(items[0]!.startsWith("<button") && items[0]!.includes(">T</kbd>"));
  assert(items[1]!.includes(`href="${appGuidePaths[locale]}"`));
  assert(items[2]!.includes(`href="${articleIndexPaths[locale]}"`));
  assert(items[3]!.startsWith("<button"));
  assert(items.every((item) => item.includes('role="menuitem"')));

  const touchMenu = renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <AppMenuPanel onEditTikz={() => {}} />
    </I18nProvider>,
  );
  assert.deepEqual(
    elements(touchMenu).map(text),
    names.filter((name) => name !== messages.chrome.shortcuts),
    `${locale}: touch phones are not offered keyboard shortcuts`,
  );

  const drag = messages.chrome.shortcutDrag;
  for (const { platform, keys } of [
    {
      platform: "mac",
      keys: [
        "⌘Z",
        "⇧⌘Z",
        "⌫",
        "↵",
        `⇧${drag}`,
        `⇧⌘${drag}`,
        `⌥⌘${drag}`,
        "⇧←↑→↓",
      ],
    },
    {
      platform: "other",
      keys: [
        "Ctrl+Z",
        "Ctrl+Shift+Z",
        "⌫",
        "↵",
        `Shift+${drag}`,
        `Ctrl+Shift+${drag}`,
        `Ctrl+Alt+${drag}`,
        "Shift+←↑→↓",
      ],
    },
  ] as const) {
    const shortcuts = renderToStaticMarkup(
      <I18nProvider initialLocale={locale}>
        <ShortcutsPanel platform={platform} />
      </I18nProvider>,
    );
    for (const key of keys)
      assert(
        shortcuts.includes(`>${key}</kbd>`),
        `${locale}: the ${platform} list uses that keyboard's names (${key})`,
      );
  }

  for (const { nodeIds, heading } of [
    { nodeIds: ["a"], heading: false },
    { nodeIds: ["b"], heading: false },
    { nodeIds: ["a", "b"], heading: true },
  ]) {
    const selection = { nodeIds, edgeIds: [] };
    const contextMenu = renderToStaticMarkup(
      <I18nProvider initialLocale={locale}>
        <GraphContextMenu
          graph={graph}
          selection={selection}
          target={{
            kind: "node",
            nodeId: nodeIds[0]!,
            anchorRect: { left: 0, top: 0, width: 72, height: 72 },
            x: 36,
            y: 36,
          }}
          onBendEdge={() => {}}
          onClose={() => {}}
          onDeleteSelection={() => {}}
          onEditEdgeValue={() => {}}
          onEditNodeLabel={() => {}}
          onResetEdgeCurve={() => {}}
          onReverseEdges={() => {}}
        />
      </I18nProvider>,
    );
    const description = describeSelection(graph, selection, messages);
    assert(
      contextMenu.includes(`aria-label="${description}"`),
      `${locale}: the menu is named after what it acts on`,
    );
    assert.equal(
      text(contextMenu).startsWith(description),
      heading,
      `${locale}: the menu only shows a heading for several items`,
    );
  }
}

console.log("Toolbar labels, menus and shortcut keys passed in every locale");

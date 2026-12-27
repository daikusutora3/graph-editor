import assert from "node:assert/strict";
import { readingCopy } from "@/features/content/shared/reading-copy";
import { createElement } from "react";
import {
  attribute,
  escaped,
  pageText,
  readingPageMarkup,
} from "@/tests/fixtures/markup";
import { renderToStaticMarkup } from "react-dom/server";

import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { GuidePage } from "@/features/content/guide/GuidePage";
import {
  guideCopy,
  guideExampleCopy,
} from "@/features/content/guide/guide-content";
import { guideVisualCopy } from "@/features/content/guide/guide-visual-content";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import { SUPPORTED_LOCALES } from "@/lib/locale";
import { appGuidePaths, appLocalePaths, getAppPathUrl } from "@/lib/site-paths";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import type { ImportFormat } from "@/features/graph-editor/io/import-utils";

const supportedFormats: readonly ImportFormat[] = [
  "contest-edge-list",
  "edge-pairs",
  "tree-edge-list",
  "parent-list",
  "weighted-parent-list",
  "adjacency-list",
  "adjacency-matrix",
  "json",
  "tikz",
];
const legacySections = ["import", "draw", "layouts", "export", "shortcuts"];
for (const locale of SUPPORTED_LOCALES) {
  const copy = guideCopy[locale];
  const exampleCopy = guideExampleCopy[locale];
  assert.deepEqual(
    copy.sections.map(({ id, subsections }) => [
      id,
      subsections.map((part) => part.id),
    ]),
    guideCopy.en.sections.map(({ id, subsections }) => [
      id,
      subsections.map((part) => part.id),
    ]),
    `${locale}: each language covers the same guide topics`,
  );
  assert.equal(
    exampleCopy.examples.length,
    guideExamples.length,
    `${locale}: each example has a translated description`,
  );

  const { markup, tags, ids, data } = readingPageMarkup(
    renderToStaticMarkup(createElement(GuidePage, { locale })),
    `${locale} guide`,
  );
  for (const tag of tags) {
    const href = attribute(tag, "href");
    if (href?.startsWith("#")) {
      const destination = ids.get(href.slice(1));
      assert(
        href === "#guide-top" ||
          (destination && attribute(destination, "tabindex") === "-1"),
        `${locale}: internal link ${href} moves keyboard focus to its content`,
      );
    }
  }
  for (const id of ["guide-content", "guide-top", "guide-start", "guide-faq"]) {
    assert(ids.has(id), `${locale}: ${id} navigation target exists`);
  }
  for (const section of copy.sections) {
    assert(
      ids.has(`guide-${section.id}`) && markup.includes(escaped(section.title)),
      `${locale}: topic ${section.id} is rendered and reachable`,
    );
  }
  for (const [index, section] of legacySections.entries()) {
    assert(
      ids.has(`guide-section-${index}`) && ids.has(`guide-${section}`),
      `${locale}: the old link for ${section} remains valid`,
    );
  }
  assert(
    markup.includes(`href="${appLocalePaths[locale]}"`),
    `${locale}: users can return to their localized editor`,
  );
  for (const language of SUPPORTED_LOCALES) {
    assert(
      markup.includes(`href="${appGuidePaths[language]}"`),
      `${locale}: users can change to the ${language} guide`,
    );
  }

  const copyButtons = tags.filter(
    (tag) =>
      /^<button\b/.test(tag) &&
      attribute(tag, "aria-label")?.startsWith(
        escaped(`${readingCopy[locale].example.copy}: `),
      ),
  );
  assert.equal(
    copyButtons.length,
    guideExamples.length,
    `${locale}: every input has a copy action`,
  );
  for (const [index, example] of guideExamples.entries()) {
    const translated = exampleCopy.examples[index]!;
    assert(
      copyButtons.some(
        (tag) =>
          attribute(tag, "aria-label") ===
          escaped(`${readingCopy[locale].example.copy}: ${translated.title}`),
      ),
      `${locale}: the ${example.id} copy action identifies its own example`,
    );
    assert(
      markup.includes(`<code>${escaped(example.input)}</code>`),
      `${locale}: ${example.id} exposes complete input without JavaScript`,
    );
    assert(
      tags.some(
        (tag) =>
          /^<svg\b/.test(tag) &&
          attribute(tag, "role") === "img" &&
          attribute(tag, "aria-label") === escaped(translated.result),
      ),
      `${locale}: ${example.id} has a diagram with a translated alternative`,
    );
  }

  const tools = copy.sections
    .find(({ id }) => id === "draw")
    ?.subsections.find(({ id }) => id === "tools");
  assert.deepEqual(
    tools?.steps?.map(({ mode }) => mode),
    ["node", "edge", "select"],
  );
  for (const root of [1, 3]) {
    const visual = guideVisualCopy[locale];
    assert(markup.includes(escaped(visual.root(root))));
    assert(
      tags.some(
        (tag) =>
          tag.startsWith("<svg ") &&
          attribute(tag, "aria-label") === escaped(visual.result(root)),
      ),
    );
  }
  const { chrome } = messagesByLocale[locale];
  for (const label of Object.values(chrome.shortcutItems)) {
    assert(markup.includes(escaped(label)));
  }
  const drag = { ja: "ドラッグ", en: "Drag", "zh-Hans": "拖动" }[locale];
  for (const binding of [
    "F2",
    "Enter",
    "C",
    "L",
    "V",
    "N",
    "E",
    "Ctrl+Shift+Z",
    "Ctrl+Y",
    "Ctrl+Alt+" + drag,
    "Shift+←↑→↓",
  ]) {
    assert(markup.includes(`>${binding}</kbd>`));
  }

  const formatTable = copy.sections
    .find((section) => section.id === "import")
    ?.subsections.find((part) => part.id === "formats")?.formats;
  assert(formatTable, `${locale}: supported input formats are documented`);
  assert.equal(formatTable.length, supportedFormats.length);
  assert.equal(
    tags.filter(
      (tag) =>
        /^<details\b/.test(tag) && attribute(tag, "name") === "guide-formats",
    ).length,
    supportedFormats.length,
  );
  const contents = markup.match(/<aside\b[^>]*>[\s\S]*?<\/aside>/)?.[0];
  assert(contents);
  const toggle = contents.match(/<button\b[^>]*>/)?.[0];
  const list = contents.match(/<ol\b[^>]*>/)?.[0];
  assert(toggle && list && attribute(list, "id"));
  assert.equal(attribute(toggle, "aria-controls"), attribute(list, "id"));
  assert.equal(attribute(toggle, "aria-expanded"), "false");
  const links = contents.match(/<a\b[^>]*>/g) ?? [];
  assert.deepEqual(
    links.map((link) => attribute(link, "href")),
    [
      "#guide-examples",
      ...guideExamples.map(({ id }) => `#${id}`),
      ...copy.sections.flatMap(({ id, subsections }) => [
        `#guide-${id}`,
        ...subsections.map((part) => `#guide-${id}-${part.id}`),
      ]),
      "#guide-faq",
    ],
    `${locale}: contents follow the reading order`,
  );
  const branches = contents.match(/<button\b[^>]*>/g)?.slice(1) ?? [];
  assert.equal(branches.length, copy.sections.length + 1);
  for (const [index, button] of branches.entries()) {
    const group = attribute(button, "aria-controls");
    assert(group && ids.has(group));
    assert.equal(attribute(button, "aria-expanded"), String(index === 0));
    const childList: string | undefined = contents
      .split(`<ol id="${group}"`)[1]
      ?.split("</ol>")[0];
    assert(childList);
    assert.equal(childList.startsWith(" hidden"), index !== 0);
    const section = copy.sections[index - 1];
    for (const part of section?.subsections ?? [])
      assert(part.title.trim() && markup.includes(escaped(part.title)));
    const children = section
      ? section.subsections.map((part) => ({
          id: `guide-${section.id}-${part.id}`,
          title: part.navTitle ?? part.title,
        }))
      : guideExamples.map(({ id }, i) => ({
          id,
          title: exampleCopy.examples[i]!.navTitle,
        }));
    for (const { id, title } of children) {
      assert(childList.includes(`href="#${id}"`));
      assert(childList.includes(escaped(title)));
      assert.equal(
        tags.filter((tag) => attribute(tag, "href") === `#${id}`).length,
        1,
      );
      assert(
        tags.some(
          (tag) => tag.startsWith("<h3 ") && attribute(tag, "id") === id,
        ),
      );
    }
  }
  assert.deepEqual(
    links.filter((link) => attribute(link, "aria-current") === "location"),
    [links[0]],
    `${locale}: the first section is current on initial render`,
  );
  for (const [
    index,
    { title: name, code: input, note },
  ] of formatTable.entries()) {
    const format = supportedFormats[index]!;
    assert(
      note && markup.includes(pageText(escaped(note))),
      "the format includes the editor’s instructions",
    );
    assert.equal(
      evaluateGraphInput(input, { format: "auto", indexBase: 1 }).analysis
        .recommendedFormat,
      format,
      `${locale}: the importer recognizes the ${name} sample`,
    );
    const result = evaluateGraphInput(input, { format, indexBase: 1 }).result;
    assert.notEqual(
      result.status,
      "failure",
      `${locale}: the ${name} reference example is valid when its format is selected`,
    );
    assert.equal(
      result.warnings.length,
      0,
      `${locale}: the ${name} reference example has no invalid rows`,
    );
    assert(
      markup.includes(`<code>${escaped(input)}</code>`),
      `${locale}: the ${name} reference preserves real newlines`,
    );
  }

  assert(
    Array.isArray(data),
    `${locale}: the guide includes an article and FAQ`,
  );
  const article = data.find((entry) => entry["@type"] === "TechArticle");
  assert.equal(article?.url, getAppPathUrl(appGuidePaths[locale]));
  assert.equal(article?.headline, copy.heading);
  assert.equal(article?.inLanguage, locale);
  const faq = data.find((entry) => entry["@type"] === "FAQPage");
  assert.deepEqual(
    faq?.mainEntity,
    copy.faq.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
    `${locale}: machine-readable FAQs match the reader-facing copy`,
  );
  for (const entry of copy.faq) {
    assert(
      markup.includes(escaped(entry.question)) &&
        markup.includes(escaped(entry.answer)),
      `${locale}: every structured FAQ is also available in the HTML`,
    );
  }
  const faqMarkup = markup.match(
    /<section\b[^>]*\bid="guide-faq"[^>]*>([\s\S]*?)<\/section>/,
  )?.[1];
  assert(faqMarkup, `${locale}: the FAQ section is present`);
  const faqDisclosures = [...faqMarkup.matchAll(/<details\b[^>]*>/g)].map(
    (match) => match[0],
  );
  assert.equal(
    faqDisclosures.length,
    copy.faq.length,
    `${locale}: the accordion contains every FAQ`,
  );
  assert(
    faqDisclosures.every((tag) => attribute(tag, "name") === "guide-faq"),
    `${locale}: every FAQ belongs to the same exclusive accordion`,
  );
  assert.equal(
    tags.filter(
      (tag) =>
        /^<details\b/.test(tag) && attribute(tag, "name") === "guide-faq",
    ).length,
    faqDisclosures.length,
    `${locale}: standalone disclosures stay independent from the FAQ`,
  );
}

console.log(
  "Guide: 3-locale SSR, navigation, accessible examples, valid format inputs and FAQ parity passed",
);

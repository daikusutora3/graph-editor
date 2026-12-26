import assert from "node:assert/strict";
import { readingCopy } from "@/features/content/shared/reading-copy";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { GuidePage } from "@/features/content/guide/GuidePage";
import {
  guideCopy,
  guideExampleCopy,
} from "@/features/content/guide/guide-content";
import { guideVisualCopy } from "@/features/content/guide/guide-visual-content";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import {
  appGuidePaths,
  appLocalePaths,
  getAppGuideUrl,
  type AppLocale,
} from "@/lib/site-metadata";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import type { ImportFormat } from "@/features/graph-editor/io/import-utils";

const locales: readonly AppLocale[] = ["ja", "en", "zh-Hans"];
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
const escaped = (text: string) =>
  renderToStaticMarkup(createElement(Fragment, null, text));
const attribute = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

for (const locale of locales) {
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

  const html = renderToStaticMarkup(createElement(GuidePage, { locale }));

  // Spaces beside numbers do not break; the reader sees the same text.
  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
    .replaceAll("\u00a0", " ");
  const tags = [...markup.matchAll(/<[a-z][^>]*>/gi)].map((match) => match[0]);
  const ids = tags.flatMap((tag) => {
    const id = attribute(tag, "id");
    return id ? [id] : [];
  });
  const idSet = new Set(ids);
  assert.equal(idSet.size, ids.length, `${locale}: HTML IDs are unique`);
  assert.equal(
    tags.filter((tag) => /^<h1\b/.test(tag)).length,
    1,
    `${locale}: the guide has one primary heading`,
  );
  for (const tag of tags) {
    const href = attribute(tag, "href");
    if (href?.startsWith("#")) {
      assert(
        idSet.has(href.slice(1)),
        `${locale}: internal link ${href} reaches existing content`,
      );
      const destination = tags.find(
        (target) => attribute(target, "id") === href.slice(1),
      );
      assert(
        href === "#guide-top" ||
          (destination && attribute(destination, "tabindex") === "-1"),
        `${locale}: internal link ${href} moves keyboard focus to its content`,
      );
    }
    for (const id of (attribute(tag, "aria-labelledby") ?? "")
      .split(/\s+/)
      .filter(Boolean)) {
      assert(idSet.has(id), `${locale}: accessible heading ${id} exists`);
    }
  }
  for (const id of ["guide-content", "guide-top", "guide-start", "guide-faq"]) {
    assert(idSet.has(id), `${locale}: ${id} navigation target exists`);
  }
  for (const section of copy.sections) {
    assert(
      idSet.has(`guide-${section.id}`) &&
        markup.includes(escaped(section.title)),
      `${locale}: topic ${section.id} is rendered and reachable`,
    );
  }
  for (const [index, section] of legacySections.entries()) {
    assert(
      idSet.has(`guide-section-${index}`) && idSet.has(`guide-${section}`),
      `${locale}: the old link for ${section} remains valid`,
    );
  }
  assert(
    markup.includes(`href="${appLocalePaths[locale]}"`),
    `${locale}: users can return to their localized editor`,
  );
  for (const language of locales) {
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
    assert(group && idSet.has(group));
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
      note && markup.includes(escaped(note).replaceAll("\u00a0", " ")),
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

  const json = html.match(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  assert(json, `${locale}: guide structured data is present`);
  const data: {
    "@type": string;
    headline?: string;
    url?: string;
    inLanguage?: string;
    mainEntity?: unknown;
  }[] = JSON.parse(json);
  const article = data.find((entry) => entry["@type"] === "TechArticle");
  assert.equal(article?.url, getAppGuideUrl(locale));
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

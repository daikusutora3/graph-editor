import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

export function escaped(text: string) {
  return renderToStaticMarkup(text);
}

// Readers see a normal space where the pages keep numbers on one line.
export function pageText(html: string) {
  return html.replaceAll("\u00a0", " ");
}

export function openingTags(markup: string, tag?: string) {
  const pattern = tag ? new RegExp(`<${tag}\\b[^>]*>`, "g") : /<[a-z][^>]*>/gi;
  return markup.match(pattern) ?? [];
}

export function attribute(tag: string, name: string) {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

export function readingPageMarkup(html: string, context: string) {
  const markup = pageText(
    html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ""),
  );
  const tags = openingTags(markup);
  const ids = new Map<string, string>();
  for (const tag of tags) {
    const id = attribute(tag, "id");
    if (!id) continue;
    assert(!ids.has(id), `${context}: duplicate ID ${id}`);
    ids.set(id, tag);
  }

  assert.equal(
    tags.filter((tag) => /^<h1\b/.test(tag)).length,
    1,
    `${context}: one primary heading`,
  );
  for (const tag of tags) {
    const href = attribute(tag, "href");
    if (href?.startsWith("#")) {
      assert(ids.has(href.slice(1)), `${context}: ${href} reaches a heading`);
    }
    for (const id of (attribute(tag, "aria-labelledby") ?? "")
      .split(/\s+/)
      .filter(Boolean)) {
      assert(ids.has(id), `${context}: accessible heading ${id} exists`);
    }
    if (/^<a\b/.test(tag)) {
      assert(
        // Only the link that marks the current page or section may be blue.
        !/(?<!aria-\[current\]:)text-(?:(?:blue|indigo|cyan|sky)-|\[var\(--accent[^)]*\)\])/.test(
          attribute(tag, "class") ?? "",
        ),
        `${context}: links use neutral reading colors`,
      );
    }
  }
  assert(
    tags.some(
      (tag) =>
        /^<main\b/.test(tag) && attribute(tag, "data-reading") !== undefined,
    ),
    `${context}: the reading style scope is present`,
  );
  const json = html.match(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  assert(json, `${context}: server-rendered structured data is present`);
  return {
    markup,
    tags,
    ids,
    data: JSON.parse(json) as
      Record<string, unknown> | Record<string, unknown>[],
  };
}

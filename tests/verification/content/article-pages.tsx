import assert from "node:assert/strict";
import { readingCopy } from "@/features/content/shared/reading-copy";
import { readFileSync } from "node:fs";
import { attribute, escaped, readingPageMarkup } from "@/tests/fixtures/markup";
import { renderToStaticMarkup } from "react-dom/server";

import JapaneseArticle, {
  generateMetadata as japaneseArticleMetadata,
  generateStaticParams as japaneseArticleParams,
} from "@/app/(ja)/articles/[slug]/page";
import JapaneseArticles, {
  metadata as japaneseIndexMetadata,
} from "@/app/(ja)/articles/page";
import LocalizedArticle, {
  generateMetadata as localizedArticleMetadata,
} from "@/app/[locale]/articles/[slug]/page";
import LocalizedArticles, {
  generateMetadata as localizedIndexMetadata,
} from "@/app/[locale]/articles/page";
import { articleVariants } from "@/features/content/articles/ArticleExamplePreview";
import { ArticleIndexPage } from "@/features/content/articles/ArticleIndexPage";
import { ArticlePage } from "@/features/content/articles/ArticlePage";
import { GuidePage } from "@/features/content/guide/GuidePage";
import sitemap from "@/app/sitemap";
import {
  articleCopy,
  getArticles,
} from "@/features/content/articles/article-content";
import { articleSlugs } from "@/features/graph-editor/samples/article-examples";
import { SUPPORTED_LOCALES } from "@/lib/locale";
import {
  appGuidePaths,
  appLocalePaths,
  appRouteLocaleParams,
  articleIndexPaths,
  articlePaths,
  getAppLocaleFromParam,
  getAppPathUrl,
} from "@/lib/site-paths";
import { createArticleMetadata } from "@/lib/site-metadata";

for (const slug of articleSlugs) {
  const screenshot = readFileSync(
    new URL(
      `../../../public/articles/screenshots/${slug}-mobile.jpg`,
      import.meta.url,
    ),
  );
  assert.equal(screenshot.readUInt16BE(0), 0xffd8, `${slug}: valid JPEG start`);
  assert.equal(
    screenshot.readUInt16BE(screenshot.length - 2),
    0xffd9,
    `${slug}: complete JPEG image`,
  );
}
const sitemapEntries = sitemap();
// Editor, guide, and article index in three languages, plus each article.
const expectedSitemapEntries =
  SUPPORTED_LOCALES.length * (3 + articleSlugs.length);
assert.equal(sitemapEntries.length, expectedSitemapEntries);
assert.equal(
  new Set(sitemapEntries.map((entry) => entry.url)).size,
  expectedSitemapEntries,
);
assert.deepEqual(
  japaneseArticleParams(),
  articleSlugs.map((slug) => ({ slug })),
  "Japanese article static routes cover every published slug",
);
assert.deepEqual(
  japaneseIndexMetadata,
  createArticleMetadata("ja", articleCopy.ja),
);

for (const locale of SUPPORTED_LOCALES) {
  const copy = articleCopy[locale];
  const articles = getArticles(locale);
  const indexMetadata = createArticleMetadata(locale, copy);
  assert.equal(indexMetadata.alternates?.canonical, articleIndexPaths[locale]);
  assert.equal(indexMetadata.description, copy.description);
  for (const language of SUPPORTED_LOCALES) {
    assert.equal(
      indexMetadata.alternates?.languages?.[language],
      articleIndexPaths[language],
    );
  }
  const sitemapIndex = sitemapEntries.find(
    (entry) => entry.url === getAppPathUrl(articleIndexPaths[locale]),
  );
  assert(sitemapIndex);
  for (const language of SUPPORTED_LOCALES) {
    assert.equal(
      sitemapIndex.alternates?.languages?.[language],
      getAppPathUrl(articleIndexPaths[language]),
    );
  }
  const index = readingPageMarkup(
    renderToStaticMarkup(<ArticleIndexPage locale={locale} />),
    `${locale} index`,
  );
  const guide = readingPageMarkup(
    renderToStaticMarkup(<GuidePage locale={locale} />),
    `${locale} guide`,
  );
  assert(index.markup.includes(escaped(copy.heading)));
  assert(index.markup.includes(escaped(copy.indexIntro)));
  assert(
    index.tags.some(
      (tag) =>
        attribute(tag, "href") === articleIndexPaths[locale] &&
        attribute(tag, "aria-current") === "page",
    ),
    `${locale}: the current reading section is identified`,
  );
  assert(!Array.isArray(index.data));
  assert.equal(index.data["@type"], "ItemList");
  assert.equal(
    (index.data.itemListElement as unknown[]).length,
    articleSlugs.length,
  );
  for (const article of articles) {
    const paths = articlePaths(article.slug);
    const context = `${locale} ${article.slug}`;
    const sitemapArticle = sitemapEntries.find(
      (entry) => entry.url === getAppPathUrl(paths[locale]),
    );
    assert(sitemapArticle);
    for (const language of SUPPORTED_LOCALES) {
      assert.equal(
        sitemapArticle.alternates?.languages?.[language],
        getAppPathUrl(paths[language]),
      );
    }
    assert(index.markup.includes(escaped(article.title)));
    assert(index.markup.includes(`href="${paths[locale]}"`));
    const view = readingPageMarkup(
      renderToStaticMarkup(<ArticlePage locale={locale} article={article} />),
      context,
    );
    assert(view.markup.includes(escaped(article.title)));
    assert(view.markup.includes(escaped(article.introduction)));
    for (const section of article.sections) {
      assert(
        view.ids.has(section.id),
        `${context}: ${section.id} is reachable`,
      );
      assert(view.markup.includes(escaped(section.title)));
      // Backticks mark inline code; the reader sees the text without them.
      const text = view.markup.replace(/<[^>]+>/g, "");
      for (const line of [...section.paragraphs, ...(section.points ?? [])]) {
        assert(
          text.includes(escaped(line.replaceAll("`", ""))),
          `${context}: "${line.slice(0, 30)}" is rendered`,
        );
      }
    }
    assert(
      view.markup.includes(`<code>${escaped(article.example.input)}</code>`),
      `${context}: the full usable example is readable without JavaScript`,
    );
    const copyButton = view.tags.find(
      (tag) =>
        /^<button\b/.test(tag) &&
        attribute(tag, "aria-label") ===
          escaped(`${readingCopy[locale].example.copy}: ${article.title}`),
    );
    assert(copyButton, `${context}: the copy action names the correct example`);
    assert(/min-h-11/.test(attribute(copyButton, "class") ?? ""));
    const target = article.guide.sectionId;
    assert(guide.ids.has(target));
    assert(view.markup.includes(`href="${appGuidePaths[locale]}#${target}"`));
    assert(
      view.markup.indexOf('id="article-example"') <
        view.markup.indexOf(`id="${article.sections[0]!.id}"`),
      `${context}: the worked example comes before the explanation`,
    );
    const radioOptions = view.tags.filter(
      (tag) => attribute(tag, "role") === "radio",
    );
    assert.equal(radioOptions.length, 2);
    assert.equal(attribute(radioOptions[0]!, "aria-checked"), "true");
    assert.equal(attribute(radioOptions[1]!, "aria-checked"), "false");
    assert(
      view.markup.includes(
        escaped(
          article.slug === "edge-list" ? copy.headerLabel : copy.spacingLabel,
        ),
      ),
    );
    const variants = articleVariants(article, locale);
    const alternate = renderToStaticMarkup(variants.alternate.content);
    if (article.slug === "tikz-export") {
      assert(view.markup.includes('src="/articles/weighted-tree.png"'));
      assert(view.markup.includes('href="/articles/graph.tex"'));
      assert(alternate.includes('src="/articles/weighted-tree-spaced.png"'));
      assert(alternate.includes('href="/articles/graph-spaced.tex"'));
      assert(alternate.includes('download="graph.tex"'));
    } else {
      assert(alternate.includes("<code>4 4 2\n"));
      assert(alternate.includes(escaped(copy.extraEdge)));
    }
    const exampleLink = view.tags.find(
      (tag) => attribute(tag, "href") === appLocalePaths[locale],
    );
    assert(exampleLink, `${context}: the example can be opened in the editor`);
    assert(
      !view.markup.includes("?example="),
      `${context}: articles use the ordinary editor`,
    );
    assert(
      view.tags.some(
        (tag) =>
          /^<img\b/.test(tag) &&
          (attribute(tag, "src") ?? "").includes(`${article.slug}.jpg`),
      ),
      `${context}: an actual application screenshot accompanies the article`,
    );
    assert(
      view.tags.some(
        (tag) =>
          /^<img\b/.test(tag) &&
          attribute(tag, "src") ===
            `/articles/screenshots/${article.slug}-mobile.jpg` &&
          attribute(tag, "loading") === "lazy" &&
          Boolean(attribute(tag, "alt")),
      ),
      `${context}: the mobile application screenshot is described and lazy loaded`,
    );
    for (const language of SUPPORTED_LOCALES) {
      assert(
        view.markup.includes(`href="${paths[language]}"`),
        `${context}: language switching keeps the same article`,
      );
    }
    for (const related of article.relatedSlugs) {
      assert(view.markup.includes(`href="${articlePaths(related)[locale]}"`));
    }
    assert(
      view.tags.some(
        (tag) =>
          /^<(?:img|svg)\b/.test(tag) &&
          (attribute(tag, "alt") === escaped(article.example.result) ||
            attribute(tag, "aria-label") === escaped(article.example.result)),
      ),
      `${context}: the example diagram has a localized description`,
    );
    assert(Array.isArray(view.data));
    const structuredArticle = view.data.find(
      (entry) => entry["@type"] === "TechArticle",
    );
    assert.equal(structuredArticle?.url, getAppPathUrl(paths[locale]));
    assert.equal(structuredArticle?.headline, article.title);
    assert.equal(structuredArticle?.inLanguage, locale);
    const metadata = createArticleMetadata(locale, article);
    assert.equal(metadata.description, article.description);
    assert.equal(metadata.openGraph?.url, paths[locale]);
    assert.equal(metadata.alternates?.canonical, paths[locale]);
    for (const language of SUPPORTED_LOCALES) {
      assert.equal(metadata.alternates?.languages?.[language], paths[language]);
    }
    assert.equal(metadata.alternates?.languages?.["x-default"], paths.ja);
  }
}

assert(
  renderToStaticMarkup(<JapaneseArticles />).includes(
    escaped(articleCopy.ja.heading),
  ),
);
await Promise.all(
  articleSlugs.map(async (slug) => {
    const props = { params: Promise.resolve({ slug }) };
    const [metadata, page] = await Promise.all([
      japaneseArticleMetadata(props),
      JapaneseArticle(props),
    ]);
    assert.equal(metadata.alternates?.canonical, articlePaths(slug).ja);
    assert(renderToStaticMarkup(page).includes(`href="${appLocalePaths.ja}"`));
  }),
);
await Promise.all(
  appRouteLocaleParams.map(async (routeLocale) => {
    const locale = getAppLocaleFromParam(routeLocale);
    assert(locale);
    const props = { params: Promise.resolve({ locale: routeLocale }) };
    const [metadata, page] = await Promise.all([
      localizedIndexMetadata(props),
      LocalizedArticles(props),
    ]);
    assert.equal(metadata.alternates?.canonical, articleIndexPaths[locale]);
    assert(
      renderToStaticMarkup(page).includes(escaped(articleCopy[locale].heading)),
    );
    await Promise.all(
      articleSlugs.map(async (slug) => {
        const articleProps = {
          params: Promise.resolve({ locale: routeLocale, slug }),
        };
        const [articleMetadata, articlePage] = await Promise.all([
          localizedArticleMetadata(articleProps),
          LocalizedArticle(articleProps),
        ]);
        assert.equal(
          articleMetadata.alternates?.canonical,
          articlePaths(slug)[locale],
        );
        assert(
          renderToStaticMarkup(articlePage).includes(
            `href="${appLocalePaths[locale]}"`,
          ),
        );
      }),
    );
  }),
);

console.log(
  `Articles: ${SUPPORTED_LOCALES.length * (articleSlugs.length + 1)} localized static pages, SSR content, reachable guide links, accessible examples and metadata passed`,
);

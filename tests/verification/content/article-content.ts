import { readFileSync } from "node:fs";
import { tieSpaces } from "@/features/content/shared/tie-spaces";
import {
  articleCopy,
  articleIndexPath,
  articlePath,
  articleSamples,
  getArticle,
  getArticles,
  getArticlesForGuideSection,
} from "@/features/content/articles/article-content";
import {
  articleSlugs,
  createArticleExampleGraph,
  getArticleExample,
} from "@/features/graph-editor/samples/article-examples";
import { exportGraph } from "@/features/graph-editor/io/export-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import {
  guideCopy,
  guideExampleCopy,
} from "@/features/content/guide/guide-content";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import { type AppLocale } from "@/lib/site-metadata";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification(
  "Article content and guide links",
);
const locales: AppLocale[] = ["ja", "en", "zh-Hans"];

for (const locale of locales) {
  const articles = getArticles(locale);
  const label = `${locale}:`;
  expect(
    articles.length === articleSlugs.length,
    `${label} every article exists`,
  );
  expect(
    Object.values(articleCopy[locale]).every(
      (value) => value.trim().length > 0,
    ),
    `${label} navigation and copy labels are localized`,
  );
  expect(
    getArticle(locale, "missing-article") === undefined,
    `${label} unknown articles do not fall back to unrelated content`,
  );

  for (const slug of articleSlugs) {
    const article = getArticle(locale, slug)!;
    const seed = getArticleExample(slug)!;
    const context = `${label} ${slug}`;
    const ids = article.sections.map((section) => section.id);
    expect(
      new Set(ids).size === ids.length &&
        !ids.includes("article-example") &&
        !ids.includes("article-related"),
      `${context} section anchors are unique and do not shadow shared sections`,
    );
    expect(
      article.sections.every(
        (section) =>
          section.title.trim().length > 0 &&
          section.paragraphs.length > 0 &&
          section.paragraphs.every((paragraph) => paragraph.trim().length > 0),
      ),
      `${context} sections contain readable text`,
    );
    expect(
      article.relatedSlugs.every(
        (related) =>
          related !== slug && getArticle(locale, related) !== undefined,
      ),
      `${context} related links resolve in the same locale`,
    );
    expect(
      guideCopy[locale].sections.some(
        (section) => `guide-${section.id}` === article.guide.sectionId,
      ),
      `${context} operation links target current guide sections`,
    );
    expect(
      articlePath(locale, slug) === `${articleIndexPath(locale)}/${slug}`,
      `${context} article route keeps its locale`,
    );
    expect(
      article.example.input === seed.input &&
        article.example.nodes === seed.nodes &&
        article.example.edges === seed.edges &&
        article.example.format === seed.format &&
        article.example.weighted === seed.weighted,
      `${context} editor and article use one trusted example`,
    );
    if (article.example.guideExampleId) {
      const index = guideExamples.findIndex(
        (example) => example.id === article.example.guideExampleId,
      );
      const shared = guideExamples[index]!;
      expect(
        article.example.input === shared.input &&
          article.example.nodes === shared.nodes &&
          article.example.edges === shared.edges &&
          article.example.result ===
            guideExampleCopy[locale].examples[index]!.result,
        `${context} shared input and diagram match the guide exactly`,
      );
    }
  }

  expect(
    getArticlesForGuideSection(locale, "import")
      .map((article) => article.slug)
      .join(",") === "edge-list",
    `${label} import guide links reach the input article`,
  );
  expect(
    getArticlesForGuideSection(locale, "guide-export")
      .map((article) => article.slug)
      .join(",") === "tikz-export",
    `${label} export guide links reach the TikZ article`,
  );
}

// Both sides of the header comparison should match the real load preview.
{
  const options = {
    ...createEmptyGraphModel().settings,
    format: "auto" as const,
  };
  const input = getArticleExample("edge-list")!.input;
  const normal = evaluateGraphInput(input, options);
  const extra = evaluateGraphInput(articleSamples.extraHeaderInput, options);
  const model = extra.result.model;
  const four = model.nodes.find((node) => node.label === "4");
  expect(
    normal.analysis.recommendedFormat === "contest-edge-list" &&
      normal.result.model.nodes.length === 4 &&
      normal.result.model.edges.length === 4 &&
      normal.result.model.edges.every((edge) => edge.source !== edge.target),
    "4 4 is a header and the preview has four edges without a loop",
  );
  expect(
    extra.analysis.recommendedFormat === "edge-pairs" &&
      model.nodes.length === 4 &&
      model.edges.length === 5 &&
      four !== undefined &&
      model.edges.some(
        (edge) =>
          edge.source === four.id &&
          edge.target === four.id &&
          edge.weight === "2",
      ),
    "4 4 2 becomes a fifth edge, a loop of weight 2 on vertex 4",
  );
  for (const indexBase of [0, 1] as const) {
    const graph = evaluateGraphInput("5 2\n1 2\n2 3", { ...options, indexBase })
      .result.model;
    const isolated = graph.nodes.filter((node) =>
      graph.edges.every(
        (edge) => edge.source !== node.id && edge.target !== node.id,
      ),
    );
    expect(
      isolated.map((node) => node.label).join() ===
        (indexBase === 0 ? "0,4" : "4,5"),
      "the isolated vertices follow the selected index base",
    );
  }
}

// The TikZ article quotes the exporter's opening lines; keep them in sync.
{
  const tikz = exportGraph(createArticleExampleGraph("tikz-export"), "tikz");
  const { texSamples } = articleSamples;
  const source = (name: string) =>
    readFileSync(
      new URL(`../../../public/articles/${name}.tex`, import.meta.url),
      "utf8",
    );
  expect(
    source("graph") === tikz &&
      source("graph-spaced") === tikz.replace("y=1cm,", "y=1.6cm,"),
    "both downloadable diagrams match the editor export and differ only in spacing",
  );
  expect(
    texSamples.document.includes(texSamples.preamble) &&
      texSamples.document.includes("\\input{graph.tex}") &&
      tikz.includes(texSamples.styles) &&
      texSamples.preamble
        .split("\n")
        .every((line) => tikz.includes(`% ${line}`)) &&
      tikz.includes("node[ge label]"),
    "the TikZ article's preamble and style snippets match the exporter output",
  );
}

expect(
  articleIndexPath("ja") === "/articles" &&
    articleIndexPath("en") === "/en/articles" &&
    articleIndexPath("zh-Hans") === "/zh-hans/articles",
  "localized index routes use the existing locale path convention",
);

expect(
  tieSpaces("末尾の 2 行を消すと Enter で確定") ===
    "末尾の\u00a02\u00a0行を消すと Enter\u00a0で確定",
  "a line does not break between a number or a Latin word and what follows it",
);
expect(
  tieSpaces(" を消します") === "\u00a0を消します",
  "a line does not start with the particle after inline code",
);
expect(
  tieSpaces("4 4 2 has 1 loop") === "4 4 2 has 1 loop",
  "English text and inputs keep their ordinary spaces",
);

finish();

import Image from "next/image";
import { ContentExample } from "../shared/ContentExample";
import type { AppLocale } from "@/lib/site-metadata";
import { readingCopy } from "../shared/reading-copy";
import { reading } from "../shared/reading";
import {
  articleSamples,
  type ArticleContent,
  articleCopy,
} from "./article-content";

import { ExampleComparison } from "./ExampleComparison";

export function articleVariants(article: ArticleContent, locale: AppLocale) {
  const { example } = article;
  const copy = articleCopy[locale];
  const { example: labels, rowHint } = readingCopy[locale];

  function edgeList(input: string, extraLoop?: string) {
    return {
      label: input.split("\n")[0]!,
      description: extraLoop ?? "N=4 M=4",
      content: (
        <ContentExample
          input={input}
          title={article.title}
          labels={labels}
          diagram={{
            nodes: example.nodes,
            edges: example.edges,
            result: example.result,
          }}
          extraLoop={extraLoop}
          hint={rowHint}
        />
      ),
    };
  }

  function tree(spaced: boolean) {
    const suffix = spaced ? "-spaced" : "";
    return {
      label: spaced ? "y=1.6cm" : "y=1cm",
      description: spaced ? copy.spacedTree : copy.originalTree,
      content: (
        <ContentExample
          input={example.input}
          title={article.title}
          labels={{ ...labels, result: copy.pdfLabel }}
        >
          <div className="flex w-full flex-col items-center">
            <div className="flex h-56 w-full items-center justify-center">
              <Image
                src={`/articles/weighted-tree${suffix}.png`}
                width={522}
                height={spaced ? 673 : 475}
                alt={example.result}
                unoptimized
                className="h-auto max-h-full w-44 max-w-full rounded-md border border-[var(--line)] object-contain"
              />
            </div>
            <a
              href={`/articles/graph${suffix}.tex`}
              download="graph.tex"
              className={`${reading.link} inline-flex min-h-11 items-center justify-center px-1 text-center text-sm`}
            >
              {copy.downloadTree}
            </a>
          </div>
        </ContentExample>
      ),
    };
  }

  if (article.slug === "tikz-export") {
    return {
      label: copy.spacingLabel,
      original: tree(false),
      alternate: tree(true),
    };
  }
  return {
    label: copy.headerLabel,
    original: edgeList(example.input),
    alternate: edgeList(articleSamples.extraHeaderInput, copy.extraEdge),
  };
}

export function ArticleExamplePreview({
  article,
  locale,
}: {
  article: ArticleContent;
  locale: AppLocale;
}) {
  return <ExampleComparison {...articleVariants(article, locale)} />;
}

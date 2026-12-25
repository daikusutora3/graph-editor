import Image from "next/image";
import { ContentExample } from "@/components/content/ContentExample";
import { reading } from "@/components/content/reading";
import {
  articleSamples,
  type ArticleContent,
  type ArticleCopy,
} from "@/lib/article-content";

import { ExampleComparison } from "./ExampleComparison";

export function articleVariants(article: ArticleContent, copy: ArticleCopy) {
  const { example } = article;

  function edgeList(input: string, extraLoop?: string) {
    return {
      label: input.split("\n")[0]!,
      description: extraLoop ?? "N=4 M=4",
      content: (
        <ContentExample
          input={input}
          title={article.title}
          labels={copy}
          diagram={example}
          extraLoop={extraLoop}
          hint={copy.rowHint}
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
          labels={{ ...copy, result: copy.pdfLabel }}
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
  copy,
}: {
  article: ArticleContent;
  copy: ArticleCopy;
}) {
  return <ExampleComparison {...articleVariants(article, copy)} />;
}

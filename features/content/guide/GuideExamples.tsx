import { ContentSection, InlineText } from "../shared/ContentSection";
import { readingCopy } from "../shared/reading-copy";
import { reading } from "../shared/reading";
import { cn } from "@/lib/utils";
import { ContentExample } from "../shared/ContentExample";
import { guideVisualCopy } from "./guide-visual-content";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import { guideExampleCopy } from "./guide-content";
import type { AppLocale } from "@/lib/site-metadata";

export function GuideExamples({ locale }: { locale: AppLocale }) {
  const copy = guideExampleCopy[locale];
  const { example: labels, rowHint } = readingCopy[locale];
  return (
    <ContentSection
      id="guide-examples"
      title={copy.heading}
      description={guideVisualCopy[locale].intro}
    >
      {guideExamples.map((example, index) => {
        const text = copy.examples[index]!;
        return (
          <ContentSection
            key={example.id}
            headingId={example.id}
            headingLevel={3}
            title={text.title}
            className="mt-8 sm:mt-10"
          >
            <p className={cn("mt-2", reading.body)}>
              <InlineText text={text.description} />
            </p>
            <div className={cn("mt-4", reading.frame)}>
              <ContentExample
                input={example.input}
                title={text.title}
                labels={labels}
                hint={rowHint}
                diagram={{
                  nodes: example.nodes,
                  edges: example.edges,
                  result: text.result,
                }}
                matrix={example.id === "adjacency-matrix"}
              />
            </div>
          </ContentSection>
        );
      })}
    </ContentSection>
  );
}

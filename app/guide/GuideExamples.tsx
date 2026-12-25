import {
  ContentSection,
  InlineText,
} from "@/components/content/ContentSection";
import { reading } from "@/components/content/reading";
import { cn } from "@/lib/utils";
import { ContentExample } from "@/components/content/ContentExample";
import { guideVisualCopy } from "@/lib/guide-visual-content";
import { guideExamples } from "@/lib/guide-examples";
import { guideExampleCopy } from "@/lib/guide-content";
import type { AppLocale } from "@/lib/site-metadata";

export function GuideExamples({ locale }: { locale: AppLocale }) {
  const copy = guideExampleCopy[locale];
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
                labels={copy}
                hint={copy.rowHint}
                diagram={{ ...example, result: text.result }}
                matrix={example.id === "adjacency-matrix"}
              />
            </div>
          </ContentSection>
        );
      })}
    </ContentSection>
  );
}

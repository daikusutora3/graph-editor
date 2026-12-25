import {
  ContentSection,
  InlineText,
} from "@/components/content/ContentSection";
import { GuideShortcuts } from "./GuideShortcuts";
import type { GuideSection } from "@/lib/guide-content";
import type { AppLocale } from "@/lib/site-metadata";
import {
  DrawingExample,
  DrawingIcon,
  TreeRootComparison,
} from "./GuideOperationVisual";
import { Accordion } from "@/components/content/Accordion";
import { CodeSamples } from "@/components/content/CodeSamples";
import { reading } from "@/components/content/reading";
import { articleCopy } from "@/lib/article-content";
import { guideExampleCopy } from "@/lib/guide-content";
import { cn } from "@/lib/utils";

export function GuideSectionContent({
  section,
  locale,
}: {
  section: GuideSection;
  locale: AppLocale;
}) {
  return (
    <div className={cn("mt-3 space-y-5", reading.body)}>
      {section.description ? (
        <p>
          <InlineText text={section.description} />
        </p>
      ) : null}

      {section.subsections.map((part) => (
        <ContentSection
          key={part.id}
          headingId={`guide-${section.id}-${part.id}`}
          headingLevel={3}
          title={part.title}
        >
          <div className="mt-2 space-y-3">
            {part.text ? (
              <p>
                <InlineText text={part.text} />
              </p>
            ) : null}
            {section.id === "layouts" && part.id === "types" ? (
              <TreeRootComparison locale={locale} />
            ) : null}
            {part.steps ? (
              <ol className={reading.steps}>
                {part.steps.map((step) => (
                  <li key={step.title} className="pl-1">
                    <div
                      className={
                        step.mode
                          ? "flex flex-col gap-1 @min-[32rem]/reading:flow-root"
                          : undefined
                      }
                    >
                      {step.mode && <DrawingExample mode={step.mode} />}
                      <span className="font-semibold text-[var(--text)]">
                        {step.mode && <DrawingIcon mode={step.mode} />}
                        {step.title}
                      </span>
                      <span className="block">
                        <InlineText text={step.description} />
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}

            {part.items ? (
              <ul className={reading.list}>
                {part.items.map((item) => (
                  <li key={item} className="pl-1">
                    <InlineText text={item} />
                  </li>
                ))}
              </ul>
            ) : null}

            {part.shortcuts ? <GuideShortcuts locale={locale} /> : null}

            {part.formats ? (
              <Accordion
                name="guide-formats"
                items={part.formats.map((sample) => ({
                  id: sample.title,
                  title: sample.title,
                  content: (
                    <CodeSamples
                      hideTitle
                      labels={{
                        copy: articleCopy[locale].copySample,
                        copySuccess: guideExampleCopy[locale].copySuccess,
                        copyFailure: guideExampleCopy[locale].copyFailure,
                      }}
                      samples={[sample]}
                    />
                  ),
                }))}
              />
            ) : null}
          </div>
        </ContentSection>
      ))}
    </div>
  );
}

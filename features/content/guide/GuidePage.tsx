import { GuideExamples } from "./GuideExamples";
import { ContentFooter } from "../shared/ContentFooter";
import {
  ReadingPage,
  ReadingContainer,
  ReadingIntro,
  ReadingBody,
} from "../shared/ReadingLayout";
import { GuideSectionContent } from "./GuideSectionContent";
import { RelatedLinks } from "../shared/RelatedLinks";
import { Accordion } from "../shared/Accordion";
import { ContentSection, InlineText } from "../shared/ContentSection";
import {
  articleCopy,
  getArticlesForGuideSection,
} from "../articles/article-content";
import { GUIDE_LAST_MODIFIED, GUIDE_PUBLISHED_DATE } from "../content-dates";
import { guideCopy, guideExampleCopy } from "./guide-content";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import type { Locale } from "@/lib/locale";
import { appGuidePaths, articlePaths } from "@/lib/site-paths";
import { readingStructuredData } from "../shared/structured-data";

const legacySectionIds: Readonly<Record<string, string>> = {
  import: "guide-section-0",
  draw: "guide-section-1",
  layouts: "guide-section-2",
  export: "guide-section-3",
  shortcuts: "guide-section-4",
};

export function GuidePage({ locale }: { locale: Locale }) {
  const copy = guideCopy[locale];
  const examples = guideExampleCopy[locale];
  const entries = [
    {
      href: "#guide-examples",
      title: examples.navTitle,
      children: guideExamples.map(({ id }, index) => ({
        href: `#${id}`,
        title: examples.examples[index]!.navTitle,
      })),
    },
    ...copy.sections.map((section) => ({
      href: `#guide-${section.id}`,
      title: section.navTitle,
      children: section.subsections.map((part) => ({
        href: `#guide-${section.id}-${part.id}`,
        title: part.navTitle ?? part.title,
      })),
    })),
    { href: "#guide-faq", title: copy.faqTitle },
  ];
  const { article: articleData, breadcrumbs } = readingStructuredData(locale, {
    path: appGuidePaths[locale],
    headline: copy.heading,
    description: copy.description,
    datePublished: GUIDE_PUBLISHED_DATE,
    lastModified: GUIDE_LAST_MODIFIED,
  });
  const structuredData = [
    articleData,
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: copy.faq.map((entry) => ({
        "@type": "Question",
        name: entry.question,
        acceptedAnswer: { "@type": "Answer", text: entry.answer },
      })),
    },
    breadcrumbs,
  ];
  return (
    <ReadingPage
      locale={locale}
      section="guide"
      topId="guide-top"
      contentId="guide-content"
      skipLabel={copy.skipToContent}
      structuredData={structuredData}
    >
      <ReadingContainer>
        <ReadingBody
          id="guide-content"
          locale={locale}
          entries={entries}
          intro={
            <div id="guide-start" tabIndex={-1} className="outline-none">
              <ReadingIntro title={copy.heading} />
            </div>
          }
        >
          <GuideExamples locale={locale} />
          <div className="mt-12 space-y-12 sm:mt-16 sm:space-y-16">
            {copy.sections.map((section) => (
              <ContentSection
                key={section.id}
                id={`guide-${section.id}`}
                anchorId={legacySectionIds[section.id]}
                title={section.title}
              >
                <GuideSectionContent section={section} locale={locale} />
                <RelatedLinks
                  title={articleCopy[locale].relatedTitle}
                  label={`${section.navTitle}: ${articleCopy[locale].relatedTitle}`}
                  className="mt-6"
                  links={getArticlesForGuideSection(locale, section.id).map(
                    (article) => ({
                      href: articlePaths(article.slug)[locale],
                      title: article.title,
                    }),
                  )}
                />
              </ContentSection>
            ))}
          </div>
          <ContentSection
            id="guide-faq"
            title={copy.faqTitle}
            className="mt-12 sm:mt-16"
          >
            <Accordion
              name="guide-faq"
              className="mt-5"
              items={copy.faq.map((entry) => ({
                id: entry.question,
                title: entry.question,
                content: (
                  <p>
                    <InlineText text={entry.answer} />
                  </p>
                ),
              }))}
            />
          </ContentSection>
          <ContentFooter locale={locale} topId="guide-top" />
        </ReadingBody>
      </ReadingContainer>
    </ReadingPage>
  );
}

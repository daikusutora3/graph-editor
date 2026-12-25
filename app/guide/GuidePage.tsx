import { GuideExamples } from "./GuideExamples";
import { ContentFooter } from "@/components/content/ContentFooter";
import {
  ReadingPage,
  ReadingContainer,
  ReadingIntro,
  ReadingBody,
} from "@/components/content/ReadingLayout";
import { GuideSectionContent } from "./GuideSectionContent";
import { RelatedLinks } from "@/components/content/RelatedLinks";
import { Accordion } from "@/components/content/Accordion";
import {
  ContentSection,
  InlineText,
} from "@/components/content/ContentSection";
import {
  articleCopy,
  articlePath,
  getArticlesForGuideSection,
} from "@/lib/article-content";
import {
  GUIDE_LAST_MODIFIED,
  GUIDE_PUBLISHED_DATE,
  toIsoDate,
} from "@/lib/content-dates";
import { guideCopy, guideExampleCopy } from "@/lib/guide-content";
import { guideExamples } from "@/lib/guide-examples";
import {
  appAuthorStructuredData,
  appLocaleMetadata,
  getAppGuideUrl,
  getAppLocaleUrl,
  SITE_URL,
  type AppLocale,
} from "@/lib/site-metadata";

const legacySectionIds: Readonly<Record<string, string>> = {
  import: "guide-section-0",
  draw: "guide-section-1",
  layouts: "guide-section-2",
  export: "guide-section-3",
  shortcuts: "guide-section-4",
};

export function GuidePage({ locale }: { locale: AppLocale }) {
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
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      "@id": `${getAppGuideUrl(locale)}#article`,
      headline: copy.heading,
      description: copy.description,
      url: getAppGuideUrl(locale),
      mainEntityOfPage: getAppGuideUrl(locale),
      inLanguage: locale,
      image: `${SITE_URL}${appLocaleMetadata[locale].ogImage}`,
      datePublished: GUIDE_PUBLISHED_DATE,
      dateModified: toIsoDate(GUIDE_LAST_MODIFIED),
      author: appAuthorStructuredData,
      publisher: appAuthorStructuredData,
      about: { "@id": `${getAppLocaleUrl(locale)}#app` },
      isAccessibleForFree: true,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: copy.faq.map((entry) => ({
        "@type": "Question",
        name: entry.question,
        acceptedAnswer: { "@type": "Answer", text: entry.answer },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: copy.breadcrumbHome,
          item: getAppLocaleUrl(locale),
        },
        {
          "@type": "ListItem",
          position: 2,
          name: copy.heading,
          item: getAppGuideUrl(locale),
        },
      ],
    },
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
                      href: articlePath(locale, article.slug),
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

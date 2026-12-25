import Link from "next/link";
import { CodeSamples } from "@/components/content/CodeSamples";
import { Accordion } from "@/components/content/Accordion";
import { ContentFooter } from "@/components/content/ContentFooter";
import {
  ContentSection,
  InlineText,
} from "@/components/content/ContentSection";
import { LinkList } from "@/components/content/LinkList";
import {
  ReadingPage,
  ReadingContainer,
  ReadingIntro,
  ReadingBody,
} from "@/components/content/ReadingLayout";
import { RelatedLinks } from "@/components/content/RelatedLinks";
import { TextLink } from "@/components/content/TextLink";
import { reading } from "@/components/content/reading";
import { focusRing } from "@/components/ui/control-styles";
import { ArticleExamplePreview } from "./ArticleExamplePreview";
import { ArticleThumbnail } from "./ArticleThumbnail";
import {
  ArticleScreenshot,
  articleScreenshotSections,
} from "./ArticleScreenshot";
import {
  articleCopy,
  articleIndexPath,
  articlePath,
  getArticle,
  type ArticleContent,
} from "@/lib/article-content";
import {
  APP_NAME,
  appAuthorStructuredData,
  appGuidePaths,
  appLocaleMetadata,
  getAppArticleUrl,
  getAppLocaleUrl,
  getAppPathUrl,
  SITE_URL,
  type AppLocale,
} from "@/lib/site-metadata";
import { cn } from "@/lib/utils";
import {
  ARTICLES_PUBLISHED_DATE,
  ARTICLES_LAST_MODIFIED,
  toIsoDate,
} from "@/lib/content-dates";

export function ArticlePage({
  locale,
  article,
}: {
  locale: AppLocale;
  article: ArticleContent;
}) {
  const copy = articleCopy[locale];
  const entries = [
    { href: "#article-example", title: copy.exampleTitle },
    ...article.sections.map((section) => ({
      href: `#${section.id}`,
      title: section.title,
    })),
    { href: "#article-related", title: copy.relatedTitle },
  ];
  const related = article.relatedSlugs.flatMap((slug) => {
    const relatedArticle = getArticle(locale, slug);
    return relatedArticle ? [relatedArticle] : [];
  });
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      "@id": `${getAppArticleUrl(locale, article.slug)}#article`,
      headline: article.title,
      datePublished: ARTICLES_PUBLISHED_DATE,
      dateModified: toIsoDate(ARTICLES_LAST_MODIFIED),
      description: article.description,
      url: getAppArticleUrl(locale, article.slug),
      mainEntityOfPage: getAppArticleUrl(locale, article.slug),
      inLanguage: locale,
      image: `${SITE_URL}${appLocaleMetadata[locale].ogImage}`,
      author: appAuthorStructuredData,
      publisher: appAuthorStructuredData,
      about: { "@id": `${getAppLocaleUrl(locale)}#app` },
      isAccessibleForFree: true,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: APP_NAME,
          item: getAppLocaleUrl(locale),
        },
        {
          "@type": "ListItem",
          position: 2,
          name: copy.articlesLink,
          item: getAppPathUrl(articleIndexPath(locale)),
        },
        {
          "@type": "ListItem",
          position: 3,
          name: article.title,
          item: getAppArticleUrl(locale, article.slug),
        },
      ],
    },
  ];

  return (
    <ReadingPage
      locale={locale}
      section="articles"
      slug={article.slug}
      topId="articles-top"
      contentId="article-content"
      skipLabel={copy.skipToContent}
      structuredData={structuredData}
    >
      <ReadingContainer>
        <ReadingBody
          id="article-content"
          locale={locale}
          entries={entries}
          intro={
            <ReadingIntro
              title={article.title}
              description={article.introduction}
              before={
                <nav
                  aria-label={copy.articlesLink}
                  className="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-[var(--muted)]"
                >
                  <Link
                    href={articleIndexPath(locale)}
                    prefetch={false}
                    className={cn(
                      focusRing,
                      "inline-flex min-h-11 items-center rounded-sm hover:text-[var(--text)] sm:min-h-0",
                    )}
                  >
                    {copy.articlesLink}
                  </Link>
                  <span aria-hidden="true" className="text-[var(--disabled)]">
                    /
                  </span>
                  <span>{article.category}</span>
                </nav>
              }
            />
          }
        >
          <div className="space-y-12 sm:space-y-16">
            <ContentSection id="article-example" title={copy.exampleTitle}>
              <ArticleExamplePreview article={article} copy={copy} />
            </ContentSection>
            {article.sections.map((section) => (
              <ContentSection
                key={section.id}
                id={section.id}
                title={section.title}
              >
                <div className={cn("mt-4 space-y-5", reading.body)}>
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph}>
                      <InlineText text={paragraph} />
                    </p>
                  ))}
                  {section.samples?.length ? (
                    <CodeSamples
                      samples={section.samples}
                      labels={{
                        copy: copy.copySample,
                        copySuccess: copy.copySuccess,
                        copyFailure: copy.copyFailure,
                      }}
                    />
                  ) : null}
                  {section.points?.length ? (
                    <ul className={reading.list}>
                      {section.points.map((point) => (
                        <li key={point}>
                          <InlineText text={point} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                {section.id === articleScreenshotSections[article.slug] ? (
                  <>
                    <Accordion
                      name="article-screenshot"
                      className="mt-4"
                      items={[
                        {
                          id: article.slug,
                          title: copy.screenshotLabel,
                          content: (
                            <ArticleScreenshot
                              slug={article.slug}
                              locale={locale}
                            />
                          ),
                        },
                      ]}
                    />
                    <RelatedLinks
                      title={copy.operationGuideLabel}
                      className="mt-4"
                      links={[
                        {
                          href: `${appGuidePaths[locale]}#${article.guide.sectionId}`,
                          title: article.guide.label,
                        },
                      ]}
                    />
                  </>
                ) : null}
              </ContentSection>
            ))}
            <ContentSection
              id="article-related"
              title={copy.relatedTitle}
              action={
                <TextLink href={articleIndexPath(locale)} arrow>
                  {copy.allArticles}
                </TextLink>
              }
            >
              <LinkList
                className="mt-4"
                items={related.map((relatedArticle) => ({
                  href: articlePath(locale, relatedArticle.slug),
                  title: relatedArticle.title,
                  description: relatedArticle.description,
                  meta: relatedArticle.category,
                  figure: <ArticleThumbnail article={relatedArticle} />,
                }))}
              />
            </ContentSection>
          </div>
          <ContentFooter locale={locale} topId="articles-top" />
        </ReadingBody>
      </ReadingContainer>
    </ReadingPage>
  );
}

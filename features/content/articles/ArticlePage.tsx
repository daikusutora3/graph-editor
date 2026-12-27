import Link from "next/link";
import { CodeSamples } from "../shared/CodeSamples";
import { Accordion } from "../shared/Accordion";
import { ContentFooter } from "../shared/ContentFooter";
import { ContentSection, InlineText } from "../shared/ContentSection";
import { LinkList } from "../shared/LinkList";
import {
  ReadingPage,
  ReadingContainer,
  ReadingIntro,
  ReadingBody,
} from "../shared/ReadingLayout";
import { RelatedLinks } from "../shared/RelatedLinks";
import { TextLink } from "../shared/TextLink";
import { reading } from "../shared/reading";
import { focusRing } from "@/components/ui/control-styles";
import { ArticleExamplePreview } from "./ArticleExamplePreview";
import { ArticleThumbnail } from "./ArticleThumbnail";
import {
  ArticleScreenshot,
  articleScreenshotSections,
} from "./ArticleScreenshot";
import {
  articleCopy,
  getArticle,
  type ArticleContent,
} from "./article-content";
import type { Locale } from "@/lib/locale";
import {
  appGuidePaths,
  articleIndexPaths,
  articlePaths,
} from "@/lib/site-paths";
import { readingStructuredData } from "../shared/structured-data";
import { cn } from "@/lib/utils";
import {
  ARTICLES_PUBLISHED_DATE,
  ARTICLES_LAST_MODIFIED,
} from "../content-dates";

export function ArticlePage({
  locale,
  article,
}: {
  locale: Locale;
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
  const { article: articleData, breadcrumbs } = readingStructuredData(locale, {
    path: articlePaths(article.slug)[locale],
    headline: article.title,
    description: article.description,
    datePublished: ARTICLES_PUBLISHED_DATE,
    lastModified: ARTICLES_LAST_MODIFIED,
    parent: { name: copy.articlesLink, path: articleIndexPaths[locale] },
  });

  return (
    <ReadingPage
      locale={locale}
      section="articles"
      slug={article.slug}
      topId="articles-top"
      contentId="article-content"
      skipLabel={copy.skipToContent}
      structuredData={[articleData, breadcrumbs]}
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
                    href={articleIndexPaths[locale]}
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
              <ArticleExamplePreview article={article} locale={locale} />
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
                    <CodeSamples samples={section.samples} locale={locale} />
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
                <TextLink href={articleIndexPaths[locale]} arrow>
                  {copy.allArticles}
                </TextLink>
              }
            >
              <LinkList
                className="mt-4"
                items={related.map((relatedArticle) => ({
                  href: articlePaths(relatedArticle.slug)[locale],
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

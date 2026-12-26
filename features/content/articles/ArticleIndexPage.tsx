import { LinkList } from "../shared/LinkList";
import { ArticleThumbnail } from "./ArticleThumbnail";
import { ContentFooter } from "../shared/ContentFooter";
import {
  ReadingPage,
  ReadingContainer,
  ReadingIntro,
} from "../shared/ReadingLayout";
import { articleCopy, articlePath, getArticles } from "./article-content";
import { getAppPathUrl, type AppLocale } from "@/lib/site-metadata";

export function ArticleIndexPage({ locale }: { locale: AppLocale }) {
  const copy = articleCopy[locale];
  const articles = getArticles(locale);
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: copy.heading,
    itemListElement: articles.map((article, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: article.title,
      url: getAppPathUrl(articlePath(locale, article.slug)),
    })),
  };

  return (
    <ReadingPage
      locale={locale}
      section="articles"
      topId="articles-top"
      contentId="articles-content"
      skipLabel={copy.skipToContent}
      structuredData={structuredData}
    >
      <ReadingContainer>
        <ReadingIntro title={copy.heading} description={copy.indexIntro} />
        <div id="articles-content" tabIndex={-1} className="outline-none">
          <LinkList
            headingLevel={2}
            layout="columns"
            items={articles.map((article) => ({
              href: articlePath(locale, article.slug),
              title: article.title,
              description: article.description,
              meta: article.category,
              figure: <ArticleThumbnail article={article} />,
            }))}
          />
        </div>
        <ContentFooter locale={locale} topId="articles-top" />
      </ReadingContainer>
    </ReadingPage>
  );
}

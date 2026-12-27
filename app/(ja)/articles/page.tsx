import { ArticleIndexPage } from "@/features/content/articles/ArticleIndexPage";
import { articleCopy } from "@/features/content/articles/article-content";
import { createArticleMetadata } from "@/lib/site-metadata";

export const metadata = createArticleMetadata("ja", articleCopy.ja);

export default function JapaneseArticles() {
  return <ArticleIndexPage locale="ja" />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/features/content/articles/ArticlePage";
import { getArticle } from "@/features/content/articles/article-content";
import { articleSlugs } from "@/features/graph-editor/samples/article-examples";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { createArticleMetadata } from "@/lib/site-metadata";
import { getAppLocaleFromParam } from "@/lib/site-paths";

type ArticleRouteProps = {
  params: Promise<{ slug: string; locale?: string }>;
};

export function generateStaticParams() {
  return articleSlugs.map((slug) => ({ slug }));
}

async function resolveArticle({ params }: ArticleRouteProps) {
  const { slug, locale: prefix } = await params;
  // Only the unprefixed Japanese route omits the locale segment.
  const locale =
    prefix === undefined ? DEFAULT_LOCALE : getAppLocaleFromParam(prefix);
  if (!locale) return;
  const article = getArticle(locale, slug);
  return article && { locale, article };
}

export async function generateMetadata(
  props: ArticleRouteProps,
): Promise<Metadata> {
  const page = await resolveArticle(props);
  return page ? createArticleMetadata(page.locale, page.article) : {};
}

export default async function ArticleRoute(props: ArticleRouteProps) {
  const page = await resolveArticle(props);
  if (!page) notFound();
  return <ArticlePage {...page} />;
}

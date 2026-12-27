import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/features/content/articles/ArticlePage";
import { getArticle } from "@/features/content/articles/article-content";
import { articleSlugs } from "@/features/graph-editor/samples/article-examples";
import { getAppLocaleFromParam } from "@/lib/site-paths";
import { createArticleMetadata } from "@/lib/site-metadata";

export const dynamicParams = false;

export function generateStaticParams() {
  return articleSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const appLocale = getAppLocaleFromParam(locale);
  if (!appLocale) return {};
  const article = getArticle(appLocale, slug);
  return article ? createArticleMetadata(appLocale, article) : {};
}

export default async function LocalizedArticle({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const appLocale = getAppLocaleFromParam(locale);
  if (!appLocale) notFound();
  const article = getArticle(appLocale, slug);
  if (!article) notFound();
  return <ArticlePage locale={appLocale} article={article} />;
}

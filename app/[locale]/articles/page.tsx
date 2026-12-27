import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleIndexPage } from "@/features/content/articles/ArticleIndexPage";
import { articleCopy } from "@/features/content/articles/article-content";
import { getAppLocaleFromParam } from "@/lib/site-paths";
import { createArticleMetadata } from "@/lib/site-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) return {};
  return createArticleMetadata(appLocale, articleCopy[appLocale]);
}

export default async function LocalizedArticles({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) notFound();
  return <ArticleIndexPage locale={appLocale} />;
}

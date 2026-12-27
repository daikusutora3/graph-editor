import type { Metadata } from "next";
import { ArticleIndexPage } from "@/features/content/articles/ArticleIndexPage";
import { articleCopy } from "@/features/content/articles/article-content";
import { createArticleMetadata } from "@/lib/site-metadata";
import {
  requireRouteLocale,
  routeLocale,
  type LocalizedPageProps,
} from "../route-locale";

export async function generateMetadata(
  props: LocalizedPageProps,
): Promise<Metadata> {
  const locale = await routeLocale(props);
  return locale ? createArticleMetadata(locale, articleCopy[locale]) : {};
}

export default async function LocalizedArticles(props: LocalizedPageProps) {
  return <ArticleIndexPage locale={await requireRouteLocale(props)} />;
}

import type { MetadataRoute } from "next";

import {
  ARTICLES_LAST_MODIFIED,
  GUIDE_LAST_MODIFIED,
  HOME_LAST_MODIFIED,
} from "@/features/content/content-dates";
import { articleSlugs } from "@/features/graph-editor/samples/article-examples";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from "@/lib/locale";
import {
  appGuidePaths,
  appLocalePaths,
  articlePaths,
  articleIndexPaths,
  getAppPathUrl,
  languageAlternates,
} from "@/lib/site-paths";

export const dynamic = "force-static";

function entry(
  locale: Locale,
  paths: Record<Locale, string>,
  lastModified: Date,
  priority: number,
): MetadataRoute.Sitemap[number] {
  const languages = Object.fromEntries(
    Object.entries(languageAlternates(paths)).map(([language, path]) => [
      language,
      getAppPathUrl(path),
    ]),
  );
  return {
    url: languages[locale]!,
    lastModified,
    changeFrequency: "monthly",
    priority,
    alternates: { languages },
  };
}

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...SUPPORTED_LOCALES.map((locale) =>
      entry(
        locale,
        appLocalePaths,
        HOME_LAST_MODIFIED,
        locale === DEFAULT_LOCALE ? 1 : 0.9,
      ),
    ),
    ...SUPPORTED_LOCALES.map((locale) =>
      entry(locale, appGuidePaths, GUIDE_LAST_MODIFIED, 0.7),
    ),
    ...SUPPORTED_LOCALES.flatMap((locale) => [
      entry(locale, articleIndexPaths, ARTICLES_LAST_MODIFIED, 0.7),
      ...articleSlugs.map((slug) =>
        entry(locale, articlePaths(slug), ARTICLES_LAST_MODIFIED, 0.6),
      ),
    ]),
  ];
}

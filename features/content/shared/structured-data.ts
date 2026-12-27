import type { Locale } from "@/lib/locale";
import {
  APP_NAME,
  appAuthorStructuredData,
  appLocaleMetadata,
} from "@/lib/site-metadata";
import { getAppLocaleUrl, getAppPathUrl } from "@/lib/site-paths";
import { toIsoDate } from "../content-dates";

export function readingStructuredData(
  locale: Locale,
  page: {
    path: string;
    headline: string;
    description: string;
    datePublished: string;
    lastModified: Date;
    parent?: { name: string; path: string };
  },
) {
  const home = getAppLocaleUrl(locale);
  const url = getAppPathUrl(page.path);
  const trail = [{ name: APP_NAME, item: home }];
  if (page.parent) {
    trail.push({
      name: page.parent.name,
      item: getAppPathUrl(page.parent.path),
    });
  }
  trail.push({ name: page.headline, item: url });

  return {
    article: {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      "@id": `${url}#article`,
      headline: page.headline,
      description: page.description,
      url,
      mainEntityOfPage: url,
      inLanguage: locale,
      image: getAppPathUrl(appLocaleMetadata[locale].ogImage),
      datePublished: page.datePublished,
      dateModified: toIsoDate(page.lastModified),
      author: appAuthorStructuredData,
      publisher: appAuthorStructuredData,
      about: { "@id": `${home}#app` },
      isAccessibleForFree: true,
    },
    breadcrumbs: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: trail.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        ...item,
      })),
    },
  };
}

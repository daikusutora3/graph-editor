import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from "./locale";

export const SITE_URL = "https://graph-editor.daikusutora3.workers.dev";

function localizedPaths(suffix: string): Record<Locale, string> {
  return {
    ja: suffix || "/",
    en: `/en${suffix}`,
    "zh-Hans": `/zh-hans${suffix}`,
  };
}

export const appLocalePaths = localizedPaths("");
export const appGuidePaths = localizedPaths("/guide");
export const articleIndexPaths = articlePaths();

export function articlePaths(slug?: string) {
  return localizedPaths(`/articles${slug ? `/${slug}` : ""}`);
}

export function languageAlternates(paths: Record<Locale, string>) {
  return { ...paths, "x-default": paths[DEFAULT_LOCALE] };
}

const prefixedLocales = SUPPORTED_LOCALES.filter(
  (locale) => locale !== DEFAULT_LOCALE,
);
export const appRouteLocaleParams = prefixedLocales.map((locale) =>
  appLocalePaths[locale].slice(1),
);

export function getAppLocaleFromParam(param: string) {
  return prefixedLocales.find(
    (locale) => appLocalePaths[locale] === `/${param}`,
  );
}

export function getAppLocaleUrl(locale: Locale) {
  return getAppPathUrl(appLocalePaths[locale]);
}

export function getAppPathUrl(path: string) {
  return path === "/" ? SITE_URL : new URL(path, SITE_URL).toString();
}

import { notFound } from "next/navigation";

import { GuidePage } from "@/features/content/guide/GuidePage";
import { guideCopy } from "@/features/content/guide/guide-content";
import { getAppLocaleFromParam } from "@/lib/site-paths";
import { createGuidePageMetadata } from "@/lib/site-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) return {};

  return createGuidePageMetadata(appLocale, guideCopy[appLocale]);
}

export default async function LocalizedGuide({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) notFound();
  return <GuidePage locale={appLocale} />;
}

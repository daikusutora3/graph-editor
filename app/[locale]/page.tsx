import { notFound } from "next/navigation";

import { GraphEditor } from "@/features/graph-editor/shell/GraphEditor";
import { getAppLocaleFromParam } from "@/lib/site-paths";
import { createAppPageMetadata } from "@/lib/site-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) return {};

  return createAppPageMetadata(appLocale);
}

export default async function LocalizedHome({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const appLocale = getAppLocaleFromParam((await params).locale);
  if (!appLocale) notFound();
  return <GraphEditor initialLocale={appLocale} />;
}

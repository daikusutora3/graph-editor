import { GuidePage } from "@/features/content/guide/GuidePage";
import { guideCopy } from "@/features/content/guide/guide-content";
import { createGuidePageMetadata } from "@/lib/site-metadata";
import {
  requireRouteLocale,
  routeLocale,
  type LocalizedPageProps,
} from "../route-locale";

export async function generateMetadata(props: LocalizedPageProps) {
  const locale = await routeLocale(props);
  return locale ? createGuidePageMetadata(locale, guideCopy[locale]) : {};
}

export default async function LocalizedGuide(props: LocalizedPageProps) {
  return <GuidePage locale={await requireRouteLocale(props)} />;
}

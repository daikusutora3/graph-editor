import { GraphEditor } from "@/features/graph-editor/shell/GraphEditor";
import { createAppPageMetadata } from "@/lib/site-metadata";
import {
  requireRouteLocale,
  routeLocale,
  type LocalizedPageProps,
} from "./route-locale";

export async function generateMetadata(props: LocalizedPageProps) {
  const locale = await routeLocale(props);
  return locale ? createAppPageMetadata(locale) : {};
}

export default async function LocalizedHome(props: LocalizedPageProps) {
  return <GraphEditor initialLocale={await requireRouteLocale(props)} />;
}

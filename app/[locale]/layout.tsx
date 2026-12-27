import type { ReactNode } from "react";

import { appRouteLocaleParams } from "@/lib/site-paths";
import { appRootMetadata, appViewport } from "@/lib/site-metadata";

import { LocaleRootLayout } from "../LocaleRootLayout";
import { requireRouteLocale, type LocalizedPageProps } from "./route-locale";
import "../globals.css";

export const dynamicParams = false;
export const metadata = appRootMetadata;
export const viewport = appViewport;

export function generateStaticParams() {
  return appRouteLocaleParams.map((locale) => ({ locale }));
}

export default async function LocalizedRootLayout(
  props: LocalizedPageProps & { children: ReactNode },
) {
  const locale = await requireRouteLocale(props);
  return <LocaleRootLayout locale={locale}>{props.children}</LocaleRootLayout>;
}

import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { appRouteLocaleParams, getAppLocaleFromParam } from "@/lib/site-paths";
import { appRootMetadata, appViewport } from "@/lib/site-metadata";

import { LocaleRootLayout } from "../LocaleRootLayout";
import "../globals.css";

export const dynamicParams = false;
export const metadata = appRootMetadata;
export const viewport = appViewport;

export function generateStaticParams() {
  return appRouteLocaleParams.map((locale) => ({ locale }));
}

export default async function LocalizedRootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = getAppLocaleFromParam((await params).locale);
  if (!locale) notFound();
  return <LocaleRootLayout locale={locale}>{children}</LocaleRootLayout>;
}

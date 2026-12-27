import { notFound } from "next/navigation";
import { getAppLocaleFromParam } from "@/lib/site-paths";

export type LocalizedPageProps = { params: Promise<{ locale: string }> };

export async function routeLocale({ params }: LocalizedPageProps) {
  return getAppLocaleFromParam((await params).locale);
}

export async function requireRouteLocale(props: LocalizedPageProps) {
  return (await routeLocale(props)) ?? notFound();
}

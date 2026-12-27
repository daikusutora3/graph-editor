import type { Locale } from "@/lib/locale";
import type { GuideCopy, GuideExampleCopy } from "./copy/types";
import * as ja from "./copy/ja";
import * as en from "./copy/en";
import * as zhHans from "./copy/zh-hans";

export type { GuideSection } from "./copy/types";

export const guideCopy: Record<Locale, GuideCopy> = {
  ja: ja.guide,
  en: en.guide,
  "zh-Hans": zhHans.guide,
};

export const guideExampleCopy: Record<Locale, GuideExampleCopy> = {
  ja: ja.examples,
  en: en.examples,
  "zh-Hans": zhHans.examples,
};

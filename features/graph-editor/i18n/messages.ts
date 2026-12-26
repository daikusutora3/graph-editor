import type { Locale } from "@/lib/locale";
import type { Messages } from "./messages/types";
import { ja } from "./messages/ja";
import { en } from "./messages/en";
import { zhHans } from "./messages/zh-hans";

export const messagesByLocale: Record<Locale, Messages> = {
  ja,
  en,
  "zh-Hans": zhHans,
};

export type { Messages };

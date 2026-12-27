import type { Locale } from "@/lib/locale";
import type { SampleMessages } from "./messages/types";
import { jaSamples } from "./messages/ja-samples";
import { enSamples } from "./messages/en-samples";
import { zhHansSamples } from "./messages/zh-hans-samples";

// Keep the multilingual gallery dictionary in the gallery's lazy chunk.
export const sampleMessagesByLocale: Record<Locale, SampleMessages> = {
  ja: jaSamples,
  en: enSamples,
  "zh-Hans": zhHansSamples,
};

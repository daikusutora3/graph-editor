import { GuidePage } from "@/features/content/guide/GuidePage";
import { guideCopy } from "@/features/content/guide/guide-content";
import { createGuidePageMetadata } from "@/lib/site-metadata";

export const metadata = createGuidePageMetadata("ja", guideCopy.ja);

export default function JapaneseGuide() {
  return <GuidePage locale="ja" />;
}

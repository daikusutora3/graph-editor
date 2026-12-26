import type { ArticleSlug } from "@/features/graph-editor/samples/article-examples";
import type { AppLocale } from "@/lib/site-metadata";

export const articleScreenshotCaptions: Record<
  AppLocale,
  Record<ArticleSlug, string>
> = {
  ja: {
    "edge-list":
      "「読み込み」で N=4、M=4 を確認し、「グラフに反映」を押します。",
    "tikz-export":
      "「書き出し」で「TikZ (TeX)」を選び、下の「.tex で保存」を押します。",
  },
  en: {
    "edge-list":
      "Paste the edge list into Load. Check N=4, M=4 and the connections, then apply it.",
    "tikz-export": "Choose TikZ (TeX) in Export. Save it as a .tex file.",
  },
  "zh-Hans": {
    "edge-list":
      "在“加载”中粘贴边列表，会显示预览。确认 N=4、M=4 和连边后再应用。",
    "tikz-export": "在“导出”中选择“TikZ (TeX)”。保存为 .tex 文件。",
  },
};

export const articleScreenshotInterfaceNotes: Record<AppLocale, string> = {
  ja: "",
  en: " (Japanese interface.)",
  "zh-Hans": "（截图为日语界面。）",
};

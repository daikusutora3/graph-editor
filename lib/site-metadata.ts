import type { Metadata, Viewport } from "next";
import { DEFAULT_LOCALE, type Locale } from "./locale";

import {
  SITE_URL,
  appLocalePaths,
  appGuidePaths,
  getAppLocaleUrl,
  articlePaths,
  languageAlternates,
} from "./site-paths";

export const APP_NAME = "Graph Editor";
export const AUTHOR_NAME = "daikusutora3";
export const REPOSITORY_URL = "https://github.com/daikusutora3/graph-editor";

export const APP_ICON = "/brand/graph-editor-logo-512.png";
export const APP_ICON_192 = "/brand/graph-editor-logo-192.png";
const APP_ICON_48 = "/brand/graph-editor-logo-48.png";
const FAVICON = "/favicon.ico";
export const APPLE_TOUCH_ICON = "/brand/graph-editor-logo-180.png";

export const appLocaleMetadata = {
  ja: {
    title: "Graph Editor | グラフ理論の図をブラウザで描く・配置・書き出し",
    description:
      "辺リストや隣接行列を貼るだけでグラフを描画。自動配置、辺の曲げ、色分け、PNG・JSON・TikZ（TeX）書き出しに対応した無料のグラフ理論エディタです。",
    headline: "グラフ理論の図を、ブラウザで",
    features: [
      "辺リスト・隣接リスト・隣接行列・親配列を自動判定して読み込み",
      "木・DAG・二部グラフ・円形・格子など 12 種類の自動配置",
      "頂点の色分け、辺の曲げ、重みやラベルの編集",
      "図を TikZ のコードでも編集でき、片方の変更がもう片方にも反映",
      "PNG 画像、TikZ（TeX）、テキスト形式、位置や色まで残る JSON で書き出し",
    ],
    ogImage: "/brand/og-ja.png",
    keywords: [
      "グラフ理論",
      "グラフ 描画",
      "グラフ エディタ",
      "辺リスト",
      "隣接行列",
      "隣接リスト",
      "競技プログラミング",
      "木 可視化",
      "Graph Editor",
    ],
  },
  en: {
    title: "Graph Editor | Draw, arrange, and export graph theory diagrams",
    description:
      "Paste an edge list or adjacency matrix and get a graph instantly. Free browser-based graph theory editor with automatic layouts, edge bending, colors, and PNG/JSON/TikZ (TeX) export.",
    headline: "Graph theory diagrams, in the browser",
    features: [
      "Auto-detects edge lists, adjacency lists, adjacency matrices, and parent arrays",
      "12 automatic layouts: tree, DAG, bipartite, circle, grid, and more",
      "Node colors, edge bending, weights, and labels",
      "Edit the drawing or its TikZ code, and the other follows",
      "Export to PNG, TikZ (TeX), text formats, or lossless JSON with positions and colors",
    ],
    ogImage: "/brand/og-en.png",
    keywords: [
      "graph theory",
      "graph editor",
      "graph drawing",
      "graph visualization",
      "edge list",
      "adjacency matrix",
      "adjacency list",
      "competitive programming",
      "tree visualizer",
    ],
  },
  "zh-Hans": {
    title: "Graph Editor | 在浏览器中绘制、排布并导出图论图形",
    description:
      "粘贴边列表或邻接矩阵即可生成图。免费的浏览器图论编辑器，支持自动布局、边弯曲、着色以及 PNG/JSON/TikZ（TeX）导出。",
    headline: "在浏览器中绘制图论图形",
    features: [
      "自动识别边列表、邻接表、邻接矩阵和父数组",
      "树、DAG、二分图、圆形、网格等 12 种自动布局",
      "顶点着色、边弯曲、权重与标签编辑",
      "图也可以用 TikZ 代码编辑，一边改动，另一边随之更新",
      "导出 PNG、TikZ（TeX）、文本格式或包含位置与颜色的无损 JSON",
    ],
    ogImage: "/brand/og-zh-hans.png",
    keywords: [
      "图论",
      "图论 绘图",
      "图 编辑器",
      "边列表",
      "邻接矩阵",
      "邻接表",
      "算法竞赛",
      "树 可视化",
      "Graph Editor",
    ],
  },
} as const satisfies Record<Locale, unknown>;

const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

const appOpenGraphLocales: Record<Locale, string> = {
  ja: "ja_JP",
  en: "en_US",
  "zh-Hans": "zh_CN",
};

export const APP_TITLE = appLocaleMetadata[DEFAULT_LOCALE].title;
export const APP_DESCRIPTION = appLocaleMetadata[DEFAULT_LOCALE].description;

export const appViewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9fafb" },
    { media: "(prefers-color-scheme: dark)", color: "#17171a" },
  ],
  width: "device-width",
  initialScale: 1,
};

export const appRootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: APP_NAME,
  title: {
    default: APP_TITLE,
    template: `%s | ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  keywords: [...appLocaleMetadata.ja.keywords],
  authors: [{ name: AUTHOR_NAME, url: REPOSITORY_URL }],
  creator: AUTHOR_NAME,
  publisher: AUTHOR_NAME,
  category: "graph theory",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: FAVICON, sizes: "48x48 32x32 16x16", type: "image/x-icon" },
      { url: APP_ICON_48, sizes: "48x48", type: "image/png" },
      { url: APP_ICON_192, sizes: "192x192", type: "image/png" },
      { url: APP_ICON, sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: FAVICON, type: "image/x-icon" }],
    apple: [
      {
        url: APPLE_TOUCH_ICON,
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const appAuthorStructuredData = {
  "@type": "Person",
  name: AUTHOR_NAME,
  url: REPOSITORY_URL,
  sameAs: ["https://github.com/daikusutora3"],
} as const;

export function createAppStructuredData(locale: Locale) {
  const localeMetadata = appLocaleMetadata[locale];

  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": `${getAppLocaleUrl(locale)}#app`,
    name: APP_NAME,
    alternateName: `${APP_NAME} by ${AUTHOR_NAME}`,
    applicationCategory: "DesignApplication",
    applicationSubCategory: "Graph theory diagram editor",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    url: getAppLocaleUrl(locale),
    image: `${SITE_URL}${localeMetadata.ogImage}`,
    screenshot: `${SITE_URL}${localeMetadata.ogImage}`,
    description: localeMetadata.description,
    inLanguage: locale,
    featureList: [...localeMetadata.features],
    license: "https://opensource.org/licenses/MIT",
    sameAs: [REPOSITORY_URL],
    author: appAuthorStructuredData,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  } as const;
}

type PageCopy = { title: string; description: string };

function pageMetadata(
  locale: Locale,
  { title, description }: PageCopy,
  paths: Record<Locale, string>,
  type: "website" | "article",
  {
    pageTitle = title,
    imageAlt = title,
    keywords,
  }: {
    pageTitle?: string;
    imageAlt?: string;
    keywords?: readonly string[];
  },
): Metadata {
  const path = paths[locale];
  const image = appLocaleMetadata[locale].ogImage;
  const ogLocale = appOpenGraphLocales[locale];
  return {
    title: { absolute: pageTitle },
    description,
    ...(keywords && { keywords: [...keywords] }),
    alternates: { canonical: path, languages: languageAlternates(paths) },
    openGraph: {
      type,
      locale: ogLocale,
      alternateLocale: Object.values(appOpenGraphLocales).filter(
        (value) => value !== ogLocale,
      ),
      url: path,
      siteName: APP_NAME,
      title,
      description,
      images: [{ url: image, ...OG_IMAGE_SIZE, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export function createAppPageMetadata(locale: Locale): Metadata {
  const copy = appLocaleMetadata[locale];
  return pageMetadata(locale, copy, appLocalePaths, "website", {
    imageAlt: copy.headline,
    keywords: copy.keywords,
  });
}

export function createGuidePageMetadata(
  locale: Locale,
  copy: PageCopy,
): Metadata {
  const { headline, keywords } = appLocaleMetadata[locale];
  return pageMetadata(locale, copy, appGuidePaths, "article", {
    imageAlt: headline,
    keywords,
  });
}

export function createArticleMetadata(
  locale: Locale,
  copy: PageCopy & { slug?: string },
): Metadata {
  const suffix = ` | ${APP_NAME}`;
  return pageMetadata(
    locale,
    copy,
    articlePaths(copy.slug),
    copy.slug ? "article" : "website",
    {
      pageTitle: copy.title.endsWith(suffix) ? copy.title : copy.title + suffix,
    },
  );
}

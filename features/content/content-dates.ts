import { execFileSync } from "node:child_process";

const BUILD_DATE = new Date();

export const GUIDE_PUBLISHED_DATE = "2026-09-04";
export const ARTICLES_PUBLISHED_DATE = "2026-10-11";

const HOME_CONTENT_PATHS = [
  "lib/site-metadata.ts",
  "lib/site-paths.ts",
  "features/graph-editor/shell/GraphEditor.tsx",
  "features/graph-editor/ui",
  "features/graph-editor/i18n",
];

const SHARED_CONTENT_PATHS = [
  "features/content/shared",
  "features/graph-editor/samples/guide-examples.ts",
  "lib/content-navigation.ts",
  "lib/site-paths.ts",
];

const GUIDE_CONTENT_PATHS = [
  ...SHARED_CONTENT_PATHS,
  "features/content/guide",
  "features/graph-editor/io/import-examples.ts",
  "features/graph-editor/i18n/messages.ts",
  "features/graph-editor/i18n/shortcuts.ts",
  "features/graph-editor/i18n/messages",
];

function lastCommitDate(paths: string[]): Date {
  try {
    const stdout = execFileSync(
      "git",
      ["log", "-1", "--format=%cI", "--", ...paths],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    const date = new Date(stdout);

    return Number.isNaN(date.getTime()) ? BUILD_DATE : date;
  } catch {
    return BUILD_DATE;
  }
}

export const HOME_LAST_MODIFIED = lastCommitDate(HOME_CONTENT_PATHS);
export const GUIDE_LAST_MODIFIED = lastCommitDate(GUIDE_CONTENT_PATHS);
export const ARTICLES_LAST_MODIFIED = lastCommitDate([
  ...SHARED_CONTENT_PATHS,
  "features/content/articles",
  "features/content/guide/guide-content.ts",
  "features/content/guide/copy",
  "features/graph-editor/samples/article-examples.ts",
  "public/articles",
]);

export function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

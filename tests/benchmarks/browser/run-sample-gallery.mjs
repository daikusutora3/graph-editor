import { build } from "bun";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { argument } from "../cli.ts";

const temporary = mkdtempSync(join(tmpdir(), "graph-editor-gallery-"));
const sourcePath = argument("--gallery-source");
const savedSource = sourcePath ? readFileSync(sourcePath, "utf8") : null;
let browser;
try {
  const result = await build({
    entrypoints: [
      fileURLToPath(new URL("./sample-gallery.tsx", import.meta.url)),
    ],
    target: "browser",
    format: "iife",
    outdir: temporary,
    naming: "sample-gallery.js",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "gallery-render-counter",
        setup(builder) {
          builder.onLoad(
            { filter: /Sample(GalleryPane|Card)\.tsx$/ },
            ({ path }) => {
              const gallery = path.endsWith("SampleGalleryPane.tsx");
              const source = gallery ? savedSource : readFileSync(path, "utf8");
              if (source === null) return;
              const anchor = "  const { locale, messages } = useI18n();";
              if (!source.includes(anchor)) {
                if (gallery) return { loader: "tsx", contents: source };
                throw new Error("Card instrumentation anchor missing");
              }
              return {
                loader: "tsx",
                contents: source.replace(
                  anchor,
                  `${anchor}\n  (globalThis as { recordGalleryCardRender: (kind: string) => void }).recordGalleryCardRender(sample.kind);`,
                ),
              };
            },
          );
        },
      },
    ],
  });
  if (!result.success) throw new Error(result.logs.join("\n"));
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addScriptTag({ path: join(temporary, "sample-gallery.js") });
  const report = await page.evaluate(
    (requireIsolation) =>
      globalThis.runSampleGalleryBenchmark(requireIsolation),
    savedSource === null,
  );
  if (errors.length) throw new Error(errors.join("\n"));
  const outputPath = argument("--output");
  if (outputPath) writeFileSync(outputPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  rmSync(temporary, { recursive: true, force: true });
}

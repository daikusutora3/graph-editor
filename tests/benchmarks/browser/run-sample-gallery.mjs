import { readFileSync } from "node:fs";
import { runBrowserHarness } from "../../fixtures/browser-harness.mjs";
import { argument } from "../cli.ts";
import { printReport } from "../report.ts";

const sourcePath = argument("--gallery-source");
const savedSource = sourcePath ? readFileSync(sourcePath, "utf8") : null;

const report = await runBrowserHarness(
  new URL("./sample-gallery.tsx", import.meta.url),
  (page) =>
    page.evaluate(
      (requireIsolation) =>
        globalThis.runSampleGalleryBenchmark(requireIsolation),
      savedSource === null,
    ),
  {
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
  },
);
printReport(report);

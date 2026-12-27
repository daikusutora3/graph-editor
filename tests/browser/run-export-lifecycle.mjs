import { readFileSync } from "node:fs";
import { runBrowserHarness } from "../fixtures/browser-harness.mjs";

const report = await runBrowserHarness(
  new URL("./export-lifecycle-harness.tsx", import.meta.url),
  (page) => page.evaluate(() => globalThis.verifyExportLifecycle()),
  {
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "export-lifecycle-instrumentation",
        setup(builder) {
          builder.onLoad({ filter: /export-graph\.ts$/ }, (args) => {
            const source = readFileSync(args.path, "utf8");
            const anchor = "export function* createGraphExportTask(";
            if (!source.includes(anchor))
              throw new Error("Missing export task instrumentation anchor");
            return {
              loader: "ts",
              contents:
                source.replace(
                  anchor,
                  "function* createUninstrumentedGraphExportTask(",
                ) +
                `
export function createGraphExportTask(model: GraphModel, format: GraphExportFormat): Generator<void, string> {
  const task = createUninstrumentedGraphExportTask(model, format);
  return (globalThis as unknown as { wrapExportTask: (model: GraphModel, format: GraphExportFormat, task: Generator<void, string>) => Generator<void, string> }).wrapExportTask(model, format, task);
}
`,
            };
          });
          builder.onLoad({ filter: /file-actions\.ts$/ }, (args) => {
            const source = readFileSync(args.path, "utf8");
            const anchor =
              "export function downloadBlob(blob: Blob, fileName: string) {";
            if (!source.includes(anchor))
              throw new Error("Missing download instrumentation anchor");
            return {
              loader: "ts",
              contents: source.replace(
                anchor,
                `${anchor}
(globalThis as unknown as { captureExportDownload: (blob: Blob, fileName: string) => void }).captureExportDownload(blob, fileName);
return;
`,
              ),
            };
          });
        },
      },
    ],
  },
);
console.log(JSON.stringify(report));

import { readFileSync } from "node:fs";
import { runBrowserHarness } from "../fixtures/browser-harness.mjs";

const report = await runBrowserHarness(
  new URL("./dormant-work-harness.tsx", import.meta.url),
  (page) => page.evaluate(() => globalThis.verifyDormantWork()),
  {
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "dormant-parser-counters",
        setup(builder) {
          for (const [filter, anchor, kind] of [
            [
              /import-graph\.ts$/,
              "  const evaluation = evaluateGraphInputInternal(input, options);",
              "input",
            ],
            [
              /stored-graph\.ts$/,
              "export function parseStoredGraph(raw: string | null): GraphModel | null {",
              "stored",
            ],
          ]) {
            builder.onLoad({ filter }, (args) => {
              const source = readFileSync(args.path, "utf8");
              if (!source.includes(anchor))
                throw new Error(`Missing ${kind} instrumentation anchor`);
              const count = `(globalThis as { recordDormantWork: (kind: string) => void }).recordDormantWork(${JSON.stringify(kind)});`;
              return {
                loader: "ts",
                contents: source.replace(
                  anchor,
                  kind === "input"
                    ? `${count}\n${anchor}`
                    : `${anchor}\n${count}`,
                ),
              };
            });
          }
        },
      },
    ],
  },
);
console.log(JSON.stringify(report));

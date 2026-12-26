import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { checkInventory, selectSuites, suites, suiteSets } from "./suites";

const args = process.argv.slice(2);
const json = args.includes("--json");
const list = args.includes("--list");

if (args.length === 1 && args[0] === "--help") {
  console.log(`bun run test [--list] [--json] [@group | set | suite ...]
Run all suites by default. Combine groups, sets and suite names to run each matching suite once.
--list  Show the matching groups, names and files without running them.
--json  Write one JSON object to stdout. Suite logs go to stderr.

${[...new Set(suites.map(({ group }) => `@${group}`))].join(" ")}

Sets include the following suites
${[...suiteSets].map(([name, members]) => `  ${name}  ${members.join(" ")}`).join("\n")}

Try bun run test @tikz io`);
  process.exit(0);
}

let selected;
try {
  checkInventory(
    readdirSync("tests/verification", { recursive: true, encoding: "utf8" }),
  );
  selected = selectSuites(args);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (json) console.log(JSON.stringify({ status: "error", message }));
  else console.error(message);
  process.exit(2);
}

if (list) {
  if (json) console.log(JSON.stringify({ status: "listed", suites: selected }));
  else {
    for (const { group, name, path } of selected) {
      console.log(`@${group}\t${name}\t${path}`);
    }
  }
  process.exit(0);
}

const counts = { selected: selected.length, total: suites.length };
const results = [];
const started = performance.now();
for (const suite of selected) {
  if (!json) console.log(`\n> verify:${suite.name}`);
  const start = performance.now();
  const result = spawnSync("bun", ["run", suite.path], {
    stdio: json ? ["inherit", 2, 2] : "inherit",
  });
  const durationMs = Math.round(performance.now() - start);
  const passed = result.status === 0;
  results.push({ ...suite, passed, durationMs });
  if (!passed) {
    const rerun = `node scripts/toolchain.mjs run test ${suite.name}`;
    const reason =
      result.error?.message ?? result.signal ?? `exit ${result.status}`;
    const remaining = selected.length - results.length;
    if (json) {
      console.log(
        JSON.stringify({
          status: "failed",
          ...counts,
          results,
          remaining,
          reason,
          rerun,
        }),
      );
    } else {
      console.error(
        `\nFailed: ${suite.path} (${reason}). ${remaining} not run.\nRerun: ${rerun}`,
      );
    }
    process.exit(result.status ?? 1);
  }
}

const durationMs = Math.round(performance.now() - started);
if (json)
  console.log(
    JSON.stringify({ status: "passed", ...counts, results, durationMs }),
  );
else
  console.log(
    `\nVerification passed (${results.length}/${suites.length} suites, ${durationMs} ms)`,
  );

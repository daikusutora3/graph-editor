import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Only the capture manifest and copied bytes matter here. No browser is opened.
const capture = {
  locale: "en",
  theme: "dark",
  width: 701,
  height: 621,
  state: "graph",
  file: "en-dark-701x621-graph.png",
  clipped: [],
  offscreen: [],
  horizontalOverflow: false,
};

{
  using temporary = mkdtempDisposableSync(join(tmpdir(), "graph-ui-report-"));
  const input = temporary.path;
  function phase(name, results, errors = []) {
    const directory = join(input, name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "manifest.json"),
      JSON.stringify({ results, errors }),
    );
    writeFileSync(join(directory, capture.file), name);
  }
  function run() {
    return spawnSync("bun", ["scripts/audit/ui-review-report.mjs"], {
      env: {
        ...process.env,
        INPUT_DIR: input,
        OUTPUT_DIR: join(input, "report"),
      },
      encoding: "utf8",
    });
  }

  phase("before", [{ ...capture, horizontalOverflow: true }]);
  phase("after", [capture]);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const report = join(input, "report");
  const html = readFileSync(join(report, "index.html"), "utf8");
  const summary = JSON.parse(
    readFileSync(join(report, "manifest.json"), "utf8"),
  );
  assert.equal(summary.screenshots, 2);
  assert.equal(summary.records[0].before.horizontalOverflow, true);
  assert.equal(summary.records[0].after.horizontalOverflow, false);
  assert.match(html, /en \/ dark \/ 701 × 621/);
  assert.doesNotMatch(html, /<option value="(?:ja|light|900)">/);
  for (const name of ["before", "after"]) {
    assert.ok(html.includes(`src="${name}/${capture.file}"`));
    assert.equal(readFileSync(join(report, name, capture.file), "utf8"), name);
  }

  const extra = {
    ...capture,
    state: "empty",
    file: "en-dark-701x621-empty.png",
  };
  for (const [results, errors, message] of [
    [[extra], [], /Missing after/],
    [[capture, extra], [], /Extra after/],
    [[capture, capture], [], /duplicate screenshot/],
    [[capture], ["page error"], /Page errors/],
    [[{ ...capture, state: "empty" }], [], /Invalid or duplicate screenshot/],
    [[{ ...capture, clipped: ["panel"] }], [], /Remaining geometry/],
    [[{ ...capture, offscreen: ["panel"] }], [], /Remaining geometry/],
    [[{ ...capture, horizontalOverflow: true }], [], /Remaining geometry/],
  ]) {
    phase("after", results, errors);
    const failed = run();
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, message);
  }
}
console.log("UI review manifest and screenshot pairing verified");

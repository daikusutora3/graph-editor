import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { checkInventory, selectSuites, suites, suiteSets } from "../suites";

const dir = "tests/verification";
const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).map(
  (file) => file.replaceAll("\\", "/"),
);
checkInventory(files);
checkInventory(files.map((file) => file.replaceAll("/", "\\")));
assert.throws(
  () => checkInventory([...files, "new.tsx"]),
  /Unregistered file: new.tsx/,
);
assert.throws(
  () => checkInventory(files.filter((file) => file !== "core/graph-core.ts")),
  /Missing files: .*graph-core.ts/,
);
assert.throws(
  () => checkInventory(files, [...suites, suites[0]]),
  /Duplicate suite name/,
);
assert.throws(
  () => checkInventory(files, [...suites, { ...suites[0], name: "extra" }]),
  /Duplicate verification file/,
);
for (const { group, path } of suites) {
  assert.equal(
    posix.dirname(path),
    posix.join(dir, group),
    "group names match the directory",
  );
}
assert.equal(selectSuites([]), suites);
assert.throws(
  () =>
    checkInventory(files, [{ ...suites[0], name: "io" }, ...suites.slice(1)]),
  /Duplicate suite name/,
);
for (const [name, members] of suiteSets) {
  const selected = selectSuites([name]);
  assert.deepEqual(
    selected.map((suite) => suite.name),
    members,
  );
  assert.deepEqual(selectSuites([...members, name, name]), selected);
  const group = `@${selected[0]!.group}`;
  assert.deepEqual(selectSuites([name, group]), selectSuites([group]));
}
assert.ok(selectSuites(["io"]).some(({ name }) => name === "export-roundtrip"));
assert.deepEqual(
  selectSuites(["core", "@tikz", "tikz", "core"]),
  suites.filter(({ group, name }) => name === "core" || group === "tikz"),
);
assert.throws(() => selectSuites(["core", "@typo"]), /Unknown suite or group/);

// Run the real CLI against disposable stand-ins. Never invoke this suite recursively.
{
  using temporary = mkdtempDisposableSync(
    join(tmpdir(), "graph-editor-runner-"),
  );
  const fixture = temporary.path;
  function run(...args: string[]) {
    return spawnSync("bun", ["run", `${dir}/run-all.ts`, ...args], {
      cwd: fixture,
      encoding: "utf8",
    });
  }

  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const target = join(fixture, dir, file);
    mkdirSync(dirname(target), { recursive: true });
    if (file === "run-all.ts" || file === "suites.ts")
      copyFileSync(join(dir, file), target);
    else writeFileSync(target, 'console.log("ran fixture");');
  }
  writeFileSync(
    join(fixture, dir, "core/integrity.ts"),
    'console.error("fixture failure"); process.exit(7);',
  );

  const listed = run("--list", "--json");
  assert.equal(listed.status, 0, listed.stderr);
  assert.deepEqual(JSON.parse(listed.stdout).suites, suites);
  assert.doesNotMatch(listed.stderr, /ran fixture/);

  const unknown = run("core", "--typo");
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /--list/);
  assert.doesNotMatch(unknown.stdout, /ran fixture/);

  const passed = run("core", "core", "--json");
  assert.equal(passed.status, 0, passed.stderr);
  const summary = JSON.parse(passed.stdout);
  assert.equal(summary.results.length, 1);
  assert.equal(summary.selected, 1);
  assert.equal(summary.total, suites.length);
  assert.match(passed.stderr, /ran fixture/);

  const failed = run("core", "integrity", "graph-serialization", "--json");
  const report = JSON.parse(failed.stdout);
  assert.equal(failed.status, 7);
  assert.match(failed.stderr, /fixture failure/);
  assert.equal(report.status, "failed");
  assert.equal(report.results.length, 2);
  assert.equal(report.remaining, 1);
  assert.equal(report.rerun, "node scripts/toolchain.mjs run test integrity");
}
console.log("Verification runner checks passed");

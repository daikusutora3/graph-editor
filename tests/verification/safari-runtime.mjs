import { YAML } from "bun";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const workflow = YAML.parse(
  readFileSync(".github/workflows/safari.yml", "utf8"),
);
assert.deepEqual(
  Object.keys(workflow.on),
  ["workflow_dispatch"],
  "Keep the full hosted Safari matrix opt-in.",
);

// Both entry points mock native operations. Never invoke the browser runner here.
for (const args of [
  ["tests/browser/safari_runtime.py", "--self-test"],
  ["tests/browser/safari-workflow-runtime-test.py"],
]) {
  // Unittest reports on stderr. The simulated driver writes fake retries to stdout.
  execFileSync("/usr/bin/python3", ["-B", ...args], {
    stdio: ["ignore", "ignore", "inherit"],
  });
}

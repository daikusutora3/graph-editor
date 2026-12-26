import { Transpiler } from "bun";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { createVerification } from "./harness";

const { fail, finish } = createVerification("Architecture");
const graphRoots = ["core", "compute", "layouts", "io", "samples"].map(
  (directory) => `features/graph-editor/${directory}`,
);
const controls = "components/ui";
const graphFix =
  "Keep graph computation independent of the UI. Pass data in from a workflow or adapter.";
const controlFix =
  "Keep shared controls independent of the app. Pass labels, state and callbacks as props.";

function checkImport(file, specifier) {
  const target = specifier.startsWith("@/")
    ? posix.normalize(specifier.slice(2))
    : specifier.startsWith(".")
      ? posix.join(posix.dirname(file), specifier)
      : null;
  if (file.startsWith(`${controls}/`)) {
    if (target && /^(?:features|app)(?:\/|$)/.test(target)) return controlFix;
  } else if (target) {
    if (
      !graphRoots.some(
        (root) => target === root || target.startsWith(`${root}/`),
      )
    )
      return graphFix;
  } else if (
    /^(?:react|react-dom|next|jotai|cytoscape|lucide-react)(?:\/|$)/.test(
      specifier,
    )
  ) {
    return graphFix;
  }
  return null;
}

const ts = new Transpiler({ loader: "ts" });
const tsx = new Transpiler({ loader: "tsx" });
function violations(file, source) {
  const scanner = file.endsWith("x") ? tsx : ts;
  return scanner.scanImports(source).flatMap(({ path }) => {
    const fix = checkImport(file, path);
    return fix ? [`${file} imports ${path}. ${fix}`] : [];
  });
}

// Exercise the actual scanner, including syntax that a line-based check misses.
const model = "features/graph-editor/core/graph/model.ts";
const button = "components/ui/Button.tsx";
assert.deepEqual(
  violations(
    model,
    'import type { Core } from "cytoscape"; import "../../compute/numeric";',
  ),
  [],
);
assert.deepEqual(
  violations(button, 'import "@/lib/utils"; import "react";'),
  [],
);
for (const [file, source] of [
  [model, 'export * from "../../shell/state/editor-atoms";'],
  [model, 'import("@/features/graph-editor/canvas/GraphCanvas");'],
  [model, 'import "react/jsx-runtime";'],
  [button, 'import "../../features/graph-editor/i18n/locale";'],
  [button, 'import "@/lib/../app/page";'],
]) {
  assert.equal(violations(file, source).length, 1, source);
}

let checked = 0;
for (const root of [...graphRoots, controls]) {
  for (const name of readdirSync(root, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(name)) continue;
    const file = posix.join(root, name);
    for (const message of violations(file, readFileSync(file, "utf8")))
      fail(message);
    checked++;
  }
}
finish(`Architecture verification passed (${checked} modules)`);

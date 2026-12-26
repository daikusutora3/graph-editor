import { Transpiler } from "bun";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix, relative, resolve } from "node:path";
import { createVerification } from "../assertions";

const { fail, finish } = createVerification("Architecture");
const graphRoots = ["core", "compute", "layouts", "io", "samples"].map(
  (directory) => `features/graph-editor/${directory}`,
);
const graphFix =
  "Keep graph computation independent of the UI. Pass data in from a workflow or adapter.";

function checkImport(file, specifier) {
  const target = specifier.startsWith("@/")
    ? posix.normalize(specifier.slice(2))
    : specifier.startsWith(".")
      ? posix.join(posix.dirname(file), specifier)
      : null;
  if (target) {
    if (!file.startsWith("app/") && target.startsWith("app/"))
      return "Keep route code in app. Move reusable logic to the feature that owns it.";
    if (/^(components|lib)\//.test(file) && target.startsWith("features/"))
      return "Keep shared code independent of features. Pass labels, state and callbacks as props.";
    if (
      file.startsWith("features/graph-editor/") &&
      target.startsWith("features/content/")
    )
      return "The editor can load sample data directly from graph-editor/samples.";
    if (
      file.startsWith("features/content/shared/") &&
      /^features\/content\/(guide|articles)\//.test(target)
    )
      return "Share labels and components in content/shared. Pass page data as props.";
  }
  if (!graphRoots.some((root) => file.startsWith(`${root}/`))) return null;
  if (target) {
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
function violations(file, imports) {
  return imports.flatMap(({ path }) => {
    const fix = checkImport(file, path);
    return fix ? [`${file} imports ${path}. ${fix}`] : [];
  });
}

// Next.js discovers these files without an explicit import. Test files are
// deliberately excluded so a test alone cannot keep a retired tool alive.
const appEntry =
  /^app\/(?:.*\/)?(?:page|layout|loading|template|default|route|error|global-error|not-found|global-not-found|forbidden|unauthorized|manifest|robots|sitemap|icon|apple-icon|opengraph-image|twitter-image)\.[jt]sx?$/;
function scan(file, source) {
  const scanner = file.endsWith("x") ? tsx : ts;
  const { imports, exports } = scanner.scan(source);
  // A module worker is created with a URL rather than an import expression.
  for (const [, path] of source.matchAll(
    /new\s+URL\(\s*["'](\.\.?\/[^"']+\.worker\.[jt]s)["']\s*,\s*import\.meta\.url/g,
  ))
    imports.push({ path });
  return { imports, runtime: exports.length > 0 || imports.length > 0 };
}

function* dependencies(modules, file, staticOnly = false) {
  for (const { kind, path } of modules.get(file)?.imports ?? []) {
    if (staticOnly && kind !== "import-statement") continue;
    if (!path.startsWith(".") && !path.startsWith("@/")) continue;
    const specifier = path.startsWith("@/") ? resolve(path.slice(2)) : path;
    const target = Bun.resolveSync(specifier, resolve(posix.dirname(file)));
    yield relative(".", target).replaceAll("\\", "/");
  }
}

function staticCycles(modules) {
  const seen = new Set();
  const stack = [];
  const cycles = [];
  function visit(file) {
    const index = stack.indexOf(file);
    if (index >= 0) {
      cycles.push([...stack.slice(index), file]);
      return;
    }
    if (seen.has(file)) return;
    seen.add(file);
    stack.push(file);
    for (const target of dependencies(modules, file, true)) visit(target);
    stack.pop();
  }
  for (const file of modules.keys()) visit(file);
  return cycles;
}

function unreachable(modules) {
  const reached = new Set(
    [...modules.keys()].filter((file) => appEntry.test(file)),
  );
  for (const file of reached)
    for (const target of dependencies(modules, file)) reached.add(target);
  return [...modules.keys()].filter(
    (file) => modules.get(file).runtime && !reached.has(file),
  );
}

// Exercise the actual scanner, including syntax that a line-based check misses.
const model = "features/graph-editor/core/graph/model.ts";
const button = "components/ui/Button.tsx";
assert.deepEqual(
  violations(
    model,
    scan(
      model,
      'import type { Core } from "cytoscape"; import "../../compute/numeric";',
    ).imports,
  ),
  [],
);
assert.deepEqual(
  violations(
    button,
    scan(button, 'import "@/lib/utils"; import "react";').imports,
  ),
  [],
);
for (const [file, source] of [
  [model, 'export * from "../../shell/state/editor-atoms";'],
  [model, 'import("@/features/graph-editor/canvas/GraphCanvas");'],
  [model, 'import "react/jsx-runtime";'],
  [button, 'import "../../features/graph-editor/i18n/messages";'],
  [button, 'import "@/lib/../app/page";'],
  ["lib/locale.ts", 'import "@/features/content/guide/guide-content";'],
  [
    "features/graph-editor/shell/GraphEditor.tsx",
    'import("../../content/articles/ArticlePage");',
  ],
  [
    "features/content/shared/ContentFooter.tsx",
    'export * from "../guide/guide-content";',
  ],
  ["features/content/guide/GuidePage.tsx", 'import "@/app/sitemap";'],
]) {
  assert.equal(violations(file, scan(file, source).imports).length, 1, source);
}

const entry = "app/[locale]/page.tsx";
const worker = "features/graph-editor/compute/graph-compute.worker.ts";
const cycle = new Map([
  [entry, scan(entry, 'export * from "@/components/ui/Button";')],
  [button, scan(button, 'import "@/app/[locale]/page";')],
]);
assert.deepEqual(staticCycles(cycle), [[entry, button, entry]]);
cycle.set(button, scan(button, 'import("@/app/[locale]/page");'));
assert.deepEqual(staticCycles(cycle), []);
assert.deepEqual(
  unreachable(
    new Map([
      [entry, scan(entry, 'import("@/components/ui/Button");')],
      [button, scan(button, "export const x = 1;")],
      [model, scan(model, "export type Model = string;")],
      ["lib/unused.ts", scan("lib/unused.ts", "export const unused = 1;")],
    ]),
  ),
  ["lib/unused.ts"],
);
assert.deepEqual(
  scan(
    worker,
    'new Worker(new URL("./graph-compute.worker.ts", import.meta.url))',
  ).imports,
  [{ path: "./graph-compute.worker.ts" }],
);

const modules = new Map();
for (const root of ["app", "components", "features", "lib"]) {
  for (const name of readdirSync(root, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(name)) continue;
    const file = posix.join(root, name.replaceAll("\\", "/"));
    const info = scan(file, readFileSync(file, "utf8"));
    modules.set(file, info);
    for (const message of violations(file, info.imports)) fail(message);
  }
}
for (const path of staticCycles(modules))
  fail(
    `Circular import: ${path.join(" -> ")}. Extract shared logic or use a type-only import.`,
  );
for (const file of unreachable(modules))
  fail(
    `${file} is unreachable from the app. Remove it, move test helpers to tests, or check its entry point.`,
  );
finish(`Architecture verification passed (${modules.size} modules)`);

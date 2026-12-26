import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { compile } from "tailwindcss";
import { globalStyles } from "@/tests/fixtures/global-styles";

import { createVerification } from "../assertions";

/**
 * Design-system contracts for feature and page code.
 *
 * `components/ui` owns the recipes (controls, surfaces, menus, text). Everything
 * else must compose them instead of re-creating borders, surfaces, radii, type
 * sizes, blur, or colors by hand. See docs/design-system.md for the rationale and
 * the recipe to use instead of each rule below.
 */

const { expect, finish } = createVerification("Design system");
const root = fileURLToPath(new URL("../../..", import.meta.url));

const scanned = [
  "app",
  "features/content",
  "features/graph-editor/ui",
  "features/graph-editor/canvas",
  "features/graph-editor/shell",
];

type Rule = {
  id: string;
  pattern: RegExp | ((line: string) => boolean);
  fix: string;
  /** Limit the rule to files whose path matches. */
  scope?: RegExp;
};

const rules: Rule[] = [
  {
    id: "blur",
    pattern: /\bbackdrop-blur-/,
    fix: "surfaces are opaque; use surface.floating (ge-panel)",
  },
  {
    id: "arbitrary-radius",
    pattern: /\brounded(?:-[trbl]{1,2})?-\[/,
    fix: "use rounded-xl / rounded-lg / rounded-md / rounded-sm (rounded-bar for bars)",
  },
  {
    id: "arbitrary-font-size",
    pattern: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/,
    fix: "use text-meta / text-xs / text-control / text-sm and up",
  },
  {
    id: "palette-color",
    pattern:
      /\b(?:bg|text|border|fill|stroke)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b|\[#[0-9a-fA-F]{3,8}\]/,
    fix: "use a semantic token from app/styles/base.css (var(--…))",
  },
  {
    id: "control-border",
    pattern: /border-\[var\(--control-border\)\]/,
    fix: "use Select / TextInput / fieldSurface or Button variant=secondary",
  },
  {
    id: "hand-rolled-surface",
    // A full outlined surface: rounded + all-side --line border + a surface fill.
    pattern: (line) =>
      /\brounded-(?:md|lg|xl|2xl)\b/.test(line) &&
      /\bborder border-\[var\(--line\)\]/.test(line) &&
      /\bbg-\[var\(--(?:bg|panel-solid)\)\]/.test(line),
    fix: "use surface.card or surface.inset",
  },
  {
    id: "covered-by-button",
    // The code panel is left out, as it stands in for that button.
    scope: /^features\/graph-editor\/(?:canvas|ui\/chrome)\//,
    pattern: (line) =>
      line.includes("var(--ge-top-chrome-bottom,") &&
      !line.includes("var(--ge-unfinished-tikz-height)"),
    fix: "start below the button for unfinished TikZ: add var(--ge-unfinished-tikz-height)",
  },
  {
    id: "raw-button",
    // Editor UI composes the shared controls; reading pages use features/content/shared.
    scope: /^features\/graph-editor\//,
    pattern: /<(?:button|a)(?:\s|>|$)/,
    fix: "use Button, IconButton, LinkButton, ActionRow, Segment, or OptionToggle",
  },
  {
    id: "reading-recipe",
    // Guide and article pages are plain documents built from shared recipes.
    scope: /^features\/content\//,
    pattern: (line) =>
      !line.includes("reading.") &&
      /\b(?:divide-y|list-disc|list-decimal|leading-\[|text-\[clamp|text-\[var\(--accent)/.test(
        line,
      ),
    fix: "use the reading recipes (reading.body / list / steps / rows / link) from features/content/shared/reading.ts",
  },
  {
    id: "elevation-shadow",
    pattern: /\b(?:drop-)?shadow-(?:sm|md|lg|xl|2xl)\b/,
    fix: "surfaces are flat; separate them with --line borders",
  },
];

// Exceptions must say why. Keep this list short.
const allowed: Record<string, string[]> = {
  // The reading recipes themselves.
  "features/content/shared/reading.ts": ["reading-recipe"],
  // Invisible hit targets that sit on top of canvas nodes and edges.
  "features/graph-editor/canvas/GraphCanvasEdgeHitboxes.tsx": ["raw-button"],
  "features/graph-editor/canvas/GraphCanvasNodeHitboxes.tsx": ["raw-button"],
  // Color swatches are drawn as the color itself, not as a button face.
  "features/graph-editor/canvas/SelectionActionBar.tsx": ["raw-button"],
  // Start cards: the whole card (surface.card) is the button.
  "features/graph-editor/ui/chrome/EmptyState.tsx": ["raw-button"],
  // Skip link that only appears on keyboard focus.
  "features/graph-editor/shell/GraphEditor.tsx": ["raw-button"],
};

const cssSources = [
  globalStyles,
  ...["app", "components", "features"].flatMap((directory) =>
    files(join(root, directory), /\.module\.css$/).map((path) =>
      readFileSync(path, "utf8"),
    ),
  ),
];
const definedTokens = new Set(
  cssSources.flatMap((css) =>
    [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]!),
  ),
);

function files(directory: string, include = /\.(tsx|ts)$/): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return files(path, include);
    return include.test(entry) ? [path] : [];
  });
}

let checked = 0;
for (const directory of scanned) {
  for (const path of files(join(root, directory))) {
    const file = relative(root, path);
    const source = readFileSync(path, "utf8");
    const lines = source.split("\n");
    checked += 1;
    lines.forEach((line, index) => {
      if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*"))
        return;
      for (const rule of rules) {
        if (allowed[file]?.includes(rule.id)) continue;
        if (rule.scope && !rule.scope.test(file)) continue;
        const hit =
          typeof rule.pattern === "function"
            ? rule.pattern(line)
            : rule.pattern.test(line);
        expect(!hit, `${file}:${index + 1} [${rule.id}] ${rule.fix}`);
      }
      for (const match of line.matchAll(/var\((--[a-z0-9-]+)/g)) {
        const token = match[1]!;
        // Runtime-only variables, and names completed by a template (`--canvas-node-${color}`).
        if (/^--(?:ge|tw)-/.test(token) || token.endsWith("-")) continue;
        expect(
          definedTokens.has(token),
          `${file}:${index + 1} [unknown-token] ${token} is not defined in the loaded stylesheets`,
        );
      }
    });
  }
}

// Tablets and phones on their side are wider than the phone layout, so finger
// sizes have to follow the pointer as well as the layout.
const touchVariant =
  /^@custom-variant touch(?: \{[\s\S]*?^\}|.*;)$/m.exec(globalStyles)?.[0] ??
  "";
const touch = (await compile(`${touchVariant}\n@tailwind utilities;`)).build([
  "touch:hidden",
]);
expect(
  /data-layout="mobile"[^{]*\{\s*display/.test(touch),
  "[touch] the phone layout needs finger sizes",
);
expect(
  /@media \(pointer: coarse\) \{[^{]*\{\s*display/.test(touch),
  "[touch] tablets need finger sizes in every layout",
);

expect(
  checked > 50,
  `scanned only ${checked} files; check the scanned directories`,
);

finish(`Design system contracts passed (${checked} files)`);

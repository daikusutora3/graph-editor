import { markdown } from "bun";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { createVerification } from "../assertions";
import { selectSuites } from "../suites";

const { expect, finish } = createVerification("Development documentation");
const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
const pages = [
  "README.md",
  "README.ja.md",
  "README.zh-CN.md",
  ".githooks/README.md",
  "scripts/audit/README.md",
  ...readdirSync("docs")
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/${name}`),
];

// Resolve Markdown and embedded HTML links alike, including the language
// switcher and logo in each README. Fenced examples remain escaped text.
function documentLinks(source) {
  const links = new Set();
  new HTMLRewriter()
    .on("a[href]", {
      element(link) {
        links.add(link.getAttribute("href"));
      },
    })
    .on("img[src]", {
      element(image) {
        links.add(image.getAttribute("src"));
      },
    })
    .transform(markdown.html(source));
  return links;
}

const headings = new Map();

function brokenLink(file, href) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return false;
  const [path, anchor] = href.split("#");
  const target = path
    ? resolve(dirname(file), decodeURIComponent(path))
    : resolve(file);
  if (relative(".", target).startsWith("..") || !existsSync(target))
    return true;
  if (!anchor || !target.endsWith(".md")) return false;
  if (!headings.has(target)) {
    const ids = new Set();
    markdown.render(readFileSync(target, "utf8"), {
      heading(text) {
        // Keep non-Latin letters in GitHub heading links.
        ids.add(
          text
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "")
            .replaceAll(" ", "-"),
        );
      },
    });
    headings.set(target, ids);
  }
  return !headings.get(target).has(decodeURIComponent(anchor));
}

// Check references only. Never execute commands or request external links.
function checkReferences(code) {
  // Check literal repository paths in prose, skipping globs and placeholders.
  if (
    /^(?:app|components|docs|features|lib|public|scripts|tests)\/[^\s<>{}*]+$/.test(
      code,
    ) &&
    !existsSync(code)
  )
    return `missing repository path ${code}`;
  for (const line of code.split(/\n|&&/)) {
    const path = line.match(
      /\b(?:bun(?: run)?|node|python3) ((?:scripts|tests)\/\S+)/,
    )?.[1];
    if (path && !existsSync(path)) return `missing script file ${path}`;
    const run = line.match(
      /\b(?:bun|node scripts\/toolchain\.mjs) run (\S+)(.*)/,
    );
    if (!run) continue;
    if (run[1].includes("/")) {
      if (!existsSync(run[1])) return `missing script file ${run[1]}`;
      continue;
    }
    if (!Object.hasOwn(scripts, run[1]))
      return `unknown package script ${run[1]}`;
    if (run[1] === "test" && run[2].trim() !== "--help") {
      try {
        selectSuites(run[2].trim().split(/\s+/).filter(Boolean));
      } catch (error) {
        return error.message;
      }
    }
  }
  return null;
}

assert.deepEqual(
  documentLinks(
    '[Guide](docs/README.md) ![](icon.svg)\n\n<a href="README.ja.md"><img src="logo.webp"></a>\n\n`<img src="example">`',
  ),
  new Set(["docs/README.md", "icon.svg", "README.ja.md", "logo.webp"]),
);
assert.equal(
  brokenLink("README.md", "docs/development.md#missing-section"),
  true,
);
assert.match(
  checkReferences("bun run missing-command"),
  /unknown package script/,
);
assert.match(
  checkReferences("node scripts/toolchain.mjs run test @typo"),
  /Unknown suite/,
);
assert.match(checkReferences("bun run test --typo"), /Unknown suite/);
assert.match(
  checkReferences("bun tests/verification/missing.ts"),
  /missing script file/,
);
assert.match(
  checkReferences("tests/benchmarks/missing.ts"),
  /missing repository path/,
);
assert.equal(checkReferences("tests/verification/<group>/"), null);

for (const [name, command] of Object.entries(scripts)) {
  const error = checkReferences(command);
  expect(!error, `package.json (${name}): ${error}`);
}

for (const page of pages) {
  function checkCode(text) {
    const error = checkReferences(text);
    expect(!error, `${page}: ${error}`);
    return text;
  }
  const source = readFileSync(page, "utf8");
  for (const href of documentLinks(source)) {
    expect(!brokenLink(page, href), `${page}: check link ${href}`);
  }
  markdown.render(source, {
    codespan: checkCode,
    code: checkCode,
  });
}
finish(`Development documentation verified (${pages.length} pages)`);

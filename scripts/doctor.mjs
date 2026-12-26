import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Runs before installation, even when the active runtimes do not match the pins.
export function diagnose({ root, manifest, expectedNode, expectedBun, bun }) {
  let failures = 0;
  function check(ok, label, fix) {
    if (!ok) failures++;
    console.log(ok ? `OK    ${label}` : `FAIL  ${label}\n      ${fix}`);
  }
  function probe(command, ...args) {
    const result = spawnSync(command, args, {
      cwd: root,
      encoding: "utf8",
      timeout: 5000,
    });
    return result.status === 0 ? result.stdout.trim() : "";
  }

  check(
    process.versions.node === expectedNode,
    `Node ${process.versions.node}`,
    `Select Node ${expectedNode} from .node-version.` +
      (existsSync(resolve(root, ".local-bin/node"))
        ? ' Try export PATH="$PWD/.local-bin:$PATH" for checkout-local tools.'
        : ""),
  );
  const version = probe(bun, "--version");
  const source = bun === "bun" ? "PATH" : ".local-bin/bun";
  check(
    version === expectedBun,
    `Bun ${version || "unavailable"} (${source})`,
    `Install Bun ${expectedBun} on PATH or update .local-bin/bun if present.`,
  );
  check(
    Boolean(probe("/usr/bin/python3", "--version")),
    "Python for the repository policy checks",
    "Make /usr/bin/python3 available for the policy hook.",
  );

  const install = "node scripts/toolchain.mjs install --frozen-lockfile";
  const dependencies = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
  };
  const stale = Object.entries(dependencies).filter(([name, pin]) => {
    try {
      const file = resolve(root, "node_modules", name, "package.json");
      return JSON.parse(readFileSync(file, "utf8")).version !== pin;
    } catch {
      return true;
    }
  });
  check(
    !stale.length &&
      existsSync(resolve(root, "node_modules/next/dist/docs/llms.txt")),
    "Pinned direct dependencies and bundled Next.js docs",
    `Run ${install} after selecting the pinned runtimes.` +
      (stale.length
        ? ` Missing or stale: ${stale.map(([name]) => name).join(", ")}.`
        : ""),
  );

  const hooks = ["pre-commit", "commit-msg", "pre-push"];
  const executable = hooks.every((hook) => {
    try {
      accessSync(resolve(root, ".githooks", hook), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  check(
    executable &&
      probe("git", "config", "--get", "core.hooksPath") === ".githooks",
    "Git hooks",
    "Check Git and executable .githooks files. Follow .githooks/README.md for local setup.",
  );
  if (!failures)
    console.log(
      "Run node scripts/toolchain.mjs run test --help to choose checks.",
    );
  return failures ? 1 : 0;
}

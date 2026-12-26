# Development

## Start a change

1. Check `git status --short` and read the [repository policy](../AGENTS.md).
   For Next.js, look up the relevant guide in `node_modules/next/dist/docs/`
   before editing code.
2. Run `node scripts/toolchain.mjs --doctor` or `bun run doctor` if Bun is
   already available. The diagnostic checks the selected Node and
   Bun, Python, direct dependency versions, bundled Next.js docs and Git hooks.
   It can report several problems in one pass, even before installation.
   It changes no settings and does not install anything. See [local setup](#local-setup)
   for a fresh clone and [privacy setup](../.githooks/README.md) before committing.
3. Pick a check from the [map](#code-boundaries). For a bug, capture the failing
   case, fix it and rerun the same check. Include the relevant boundary case,
   such as invalid input leaving the graph and undo history intact.
4. [Widen verification](#choose-checks-for-the-change) as needed. Report
   what changed, the commands that passed, and any remaining uncertainty.
   If work stops mid-task, leave the failing case and its rerun command.

## Local setup

Run commands from the repository root. Node is pinned to **26.15.1** in
[`.node-version`](../.node-version); Bun is pinned to **1.5.0** by
`packageManager` in [`package.json`](../package.json). Use your Node version
manager to select the pinned Node. The Node type definitions target the same
26.x runtime family.

Install the exact Bun version from the
[official release](https://github.com/oven-sh/bun/releases/tag/bun-v1.5.0). Either
use it on `PATH`, or place the executable at `.local-bin/bun` for this checkout.
The latter is ignored by Git and does not change the global Bun installation.
For macOS on Apple Silicon, a repository-local installation is:

```bash
bun_download_dir="$(mktemp -d)"
curl -fL https://github.com/oven-sh/bun/releases/download/bun-v1.5.0/bun-darwin-aarch64.zip -o "$bun_download_dir/bun.zip"
unzip -q "$bun_download_dir/bun.zip" -d "$bun_download_dir"
mkdir -p .local-bin
cp "$bun_download_dir/bun-darwin-aarch64/bun" .local-bin/bun
```

Use the dependency-free Node launcher to select and verify Bun before installing
dependencies or running commands:

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

The launcher prefers `.local-bin/bun`, requires the exact Node and Bun versions,
and puts that Bun on the child process's `PATH`, so nested `bun` commands retain
the same version. It checks both pins before running the requested command.
`--doctor` can probe versions even when a pin differs. It does not download
runtimes or check Rust, browser availability or commit identity.

For the `bun` commands below, select the local installation in the current
terminal first, or use `node scripts/toolchain.mjs` in place of `bun`:

```bash
export PATH="$PWD/.local-bin:$PATH"
bun run toolchain:check
```

The install, dev, build, and integrated-check lifecycle hooks also verify the
actual calling Bun. A direct install with the wrong Bun reports an error, but
Bun can resolve dependencies or write its lockfile before running `preinstall`;
the Node launcher is the entry point that verifies before those operations.

Open the URL printed by Next.js (normally `http://localhost:3000`). Installation
runs `prepare`, which configures this checkout to use `.githooks`. The commit
hook runs the repository policy self-test and staged privacy check; the push hook
checks outgoing changes for private data. All three Git hooks, including the
commit-message check, use the Node launcher and work with a checkout-local Bun
even when Bun is absent from the shell's `PATH`.

## Code boundaries

[app](../app/) owns Next.js routes, layouts, global CSS and metadata entry points.
The localized layout generates the language prefixes once. Detail pages add the
article slugs. Keep page implementations and copy in [content](../features/content/),
editor behavior in [graph-editor](../features/graph-editor/), and the example
graphs used by both in [samples](../features/graph-editor/samples/).

[Components](../components/) contains site-wide controls and brand marks.
[lib](../lib/) holds locale, theme, metadata and other shared utilities. These
directories have no runtime imports from features. Code in
[content/shared](../features/content/shared/) receives page data through props.

Combine the groups below for changes across directories. Use
`node scripts/toolchain.mjs run` in place of `bun run` for a checkout-local Bun.

| Change                                   | Start here                                                                                                                                                          | Focused check                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Graph model, validation and transactions | [core/graph](../features/graph-editor/core/graph/)                                                                                                                  | `bun run test @core`                              |
| Undo, autosave and conflicts             | [shell/state](../features/graph-editor/shell/state/), [browser adapter](../features/graph-editor/adapters/browser/), [consistency contracts](editor-consistency.md) | `bun run test @state`                             |
| Text import, export and starter          | [io](../features/graph-editor/io/), [starter workflow](../features/graph-editor/workflows/starter/)                                                                 | `bun run test @io`                                |
| Editing as TikZ                          | [io/tikz](../features/graph-editor/io/tikz/), [session](../features/graph-editor/workflows/tikz/), [round trips](tikz-view.md)                                      | `bun run test @tikz io`                           |
| Layouts and overlaps                     | [layouts](../features/graph-editor/layouts/)                                                                                                                        | `bun run test @layout wasm-layouts wasm-overlaps` |
| Routing, bends and collision geometry    | [core/layout](../features/graph-editor/core/layout/), [routing hook](../features/graph-editor/canvas/use-edge-routing-meta.ts)                                      | `bun run test @routing @compute`                  |
| Workers, Wasm and JS fallbacks           | [compute](../features/graph-editor/compute/), [Rust kernels](../rust/graph-kernels/), [rebuild steps](rust-compute.md)                                              | `bun run test @compute`                           |
| Canvas, gestures and rendering           | [canvas](../features/graph-editor/canvas/), [Cytoscape adapter](../features/graph-editor/adapters/cytoscape/)                                                       | `bun run test @canvas`                            |
| Controls, panels and focus               | [components/ui](../components/ui/), [editor UI](../features/graph-editor/ui/), [control contracts](ui-components.md)                                                | `bun run test @ui`                                |
| Sample catalog and gallery               | [samples](../features/graph-editor/samples/)                                                                                                                        | `bun run test @samples`                           |
| WebMCP tools                             | [webmcp](../features/graph-editor/webmcp/), [tool contracts](webmcp.md)                                                                                             | `bun run test @webmcp`                            |
| Routes, locale preferences and metadata  | [app](../app/), [lib](../lib/), [editor copy](../features/graph-editor/i18n/)                                                                                       | `bun run test @content`                           |
| Guide, articles and reading controls     | [guide](../features/content/guide/), [articles](../features/content/articles/), [shared](../features/content/shared/)                                               | `bun run test @content design-system`             |
| Static preview server and redirects      | [preview handler](../scripts/audit/static-preview-server.ts), [redirect rules](../public/_redirects)                                                                | `bun run test @preview`                           |
| Tooling, test runner, docs and privacy   | [scripts](../scripts/), [verification suites](../tests/verification/suites.ts), [hooks](../.githooks/README.md)                                                     | `bun run test @harness`                           |

The [architecture check](../tests/verification/harness/architecture.mjs) inspects direct
runtime imports. Local imports in `core`, `compute`, `layouts`, `io` and `samples`
stay within those directories. Pass measured dimensions and other UI data in
from adapters or workflows. Keep route imports out of features and
page implementations out of the editor. Oxlint limits Cytoscape value
imports in product code to its adapter. Type-only references do not introduce runtime dependencies.

The check reports cycles between static imports and re-exports with the full
path back to the first module. Keep shared calculations in a module both
callers can import. Use `import type` for dependencies used only as types.

It also follows runtime imports from Next.js entry points in `app`,
including dynamic imports and module worker URLs. If it reports an unreachable
file, check the intended entry point. Remove retired code and keep helpers
used only by tests under `tests/fixtures/`.

## Choose checks for the change

[`package.json`](../package.json) defines the commands. The
[runner](../tests/verification/run-all.ts) accepts suite names, named sets and
`@group` selectors. For example, `bun run test import-detection` checks format
detection alone, `bun run test io` checks import and export contracts, and
`bun run test @io` adds the rest of the I/O directory. Use `--help` to see
the members of each set. The runner executes each matching suite once in
registry order, in its own Bun process. Unknown selectors stop the run
before any suite starts.

```bash
bun run test --help
bun run test --list @tikz
bun run test tikz-parse tikz-update
bun run test @tikz io --json
```

`--list` shows names, groups and file paths without executing tests.
`--json` sends one report to stdout and test output to stderr. Compare
`selected` with `total` to see the requested scope. `results` lists only the
suites that ran. On the first
failure the runner preserves the failing exit code and gives the rerun command
and number of unrun suites. A focused pass covers only the selected suites.
Put each suite under `tests/verification/<group>/` and register its filename
under that group in [suites.ts](../tests/verification/suites.ts). For example,
`@routing` runs the suites in [routing](../tests/verification/routing/).
The runner rejects missing, duplicate or unregistered entries. Put shared
inputs and test helpers in [fixtures](../tests/fixtures/). Keep the runner
and post-build [release check](../tests/verification/release.ts) at the top
level of [verification](../tests/verification/).

`@preview` needs a temporary listening port on `127.0.0.1`. If a sandbox
blocks that port, rerun in an environment that permits loopback connections.
The remaining groups can also be run individually while diagnosing the failure.

| Change or purpose                           | Check                                                                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Documentation only                          | `bun run test documentation` and format the edited Markdown. Check external links separately.                                      |
| A focused behavior change                   | Choose the closest suite or group in the [map](#code-boundaries) and exercise the affected behavior.                               |
| Type, lint, or formatting checks separately | `bun run typecheck`, `bun run typecheck:strict`, `bun run lint`, `bun run format:check`                                            |
| All standalone verification suites          | `bun run test`                                                                                                                     |
| Native Rust kernels                         | `bun run test:rust` — offline, locked Cargo tests                                                                                  |
| Integrated code validation                  | `bun run check` — both type checks, lint, formatting, repository policy, and verification suites                                   |
| Public-build preparation                    | `bun run check:all` — integrated checks, native Rust tests, static build, and release assertions                                   |
| UI behavior or responsive styling           | Reproduce the affected interaction in the browser. Use the [browser audits](../scripts/audit/README.md) for their covered surfaces |
| Canvas recovery, fit, history, or bends     | See the [consistency contracts](editor-consistency.md)                                                                             |

Browser audits run separately. Follow the [repository policy](../AGENTS.md)
and [browser guide](../scripts/audit/README.md) for the approved in-app preview
and human-run Playwright checks.

## Measure a change

Run the same fixtures sequentially on the same machine with locked dependencies.
Save results outside the checkout. Check output signatures before comparing
performance. A Bun CPU measurement excludes browser paint and input latency.

| Question                                             | Start with                                                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Did the initial editor download change?              | `bun run build` followed by `bun run benchmark:bundle`                                                                |
| Did a layout or route change?                        | `bun run benchmark:layouts`, `bun run benchmark:routing`, `bun run benchmark:edge-routing`                            |
| Are drag updates and cooperative slices fast enough? | `bun tests/benchmarks/editor/editor-operations.ts`, `bun tests/benchmarks/routing/interactive-routing-performance.ts` |
| Did validation or import change?                     | `bun tests/benchmarks/editor/graph-validation-performance.ts`, `bun tests/benchmarks/editor/import-performance.ts`    |
| Did editing or export change?                        | `bun tests/benchmarks/editor/history-clipboard-performance.ts`, `bun tests/benchmarks/editor/tikz-performance.ts`     |
| How do JS and Wasm compare?                          | [Kernel checks](rust-compute.md#verification-and-measurement)                                                         |

For example, run the first command before changing the importer and the second
afterward. Use a new destination for each baseline.

```sh
bun tests/benchmarks/editor/import-performance.ts --output /tmp/graph-import-before.json
bun tests/benchmarks/editor/import-performance.ts --baseline /tmp/graph-import-before.json
```

The [benchmarks](../tests/benchmarks/) directory groups CPU measurements by
editor, canvas, layout, routing and compute. For selection pruning, mixed color
edits and toolbar rendering, run `bun tests/benchmarks/editor/selection-performance.ts`.
Keep measurements that require a browser in [browser](../tests/benchmarks/browser/).
See [browser audits](../scripts/audit/README.md) for rendered interactions.

## Completion evidence

Report the change, the commands that passed, and any remaining uncertainty.
For UI changes include the tested interaction, viewport, theme and input method.
Distinguish direct observations from simulations. For documentation changes,
check the affected links and examples.

## Static build and headers

Numeric kernels and Worker execution are described in
[Rust/Wasm computation](rust-compute.md). Rebuild edited Rust with
`bun run build:wasm`; ordinary builds verify the checked-in artifact with
`bun run check:wasm` and do not require a Rust toolchain.

`bun run test:rust` and `bun run check:all` also run native kernel tests.
Install the pinned toolchain declared in
[`rust-toolchain.toml`](../rust/graph-kernels/rust-toolchain.toml) first.
Build and test scripts share toolchain selection: the repository's
`.local-bin/rust` installation when present, otherwise Cargo on `PATH`.

```bash
bun run build
```

Next.js uses `output: "export"` in [`next.config.ts`](../next.config.ts).
Cloudflare static assets use [`wrangler.jsonc`](../wrangler.jsonc).
The build transforms the [`public/_headers`](../public/_headers) template into
`out/_headers`, including page-specific CSP hashes for inline scripts.
If a page's CSP would exceed the line limit, the build first combines adjacent
Next.js Flight data pushes in the exported HTML and hashes the resulting scripts.
The generated header checks enforce the 2,000-character line limit and avoid
overlapping CSP rules. Release checks match the images and TeX downloads used by the guide and
articles to the exported pages, including assets for alternate diagrams. See [browser audits](../scripts/audit/README.md) to exercise
those headers locally. `check:all` validates the build; it does not publish it.

`node scripts/toolchain.mjs run serve:out` binds only to `127.0.0.1`, normally on
port 3123. Set `PORT` to choose another local port. It serves only files whose
canonical paths remain inside `out`, including symlink targets, and rejects
malformed URI input and directory traversal. Header rules are loaded at startup;
restart the server after rebuilding so CSP hashes match the new HTML.

## Continuous verification

[Verify](../.github/workflows/verify.yml) runs `check-all` on pushes and pull
requests. It checks public Git identities and history, installs pinned tools
and locked dependencies, then runs `node scripts/toolchain.mjs run check:all`.
The workflow has read-only repository access. Confirm deployment status
with the hosting service before reporting a release.

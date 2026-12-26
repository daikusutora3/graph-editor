# Browser audits

Keep screenshots, exports and measurements outside the repository. Record the
commit, browser version, input method and cases actually exercised. Browser
checks run separately from `bun run check:all`.

## Agent verification

Follow the [repository policy](../../AGENTS.md) for permitted routes and
operations. Keep the policy hook enabled. After a [static build](../../docs/development.md#static-build-and-headers)
start `PORT=3323 node scripts/toolchain.mjs run serve:out`. Bind an approved
route to `localGraphTab` in the in-app browser. Use only the permitted controls.
Restart the preview after rebuilding to reload the CSP hashes.

### Hosted Safari

Use the [Safari workflow](../../.github/workflows/safari.yml) on the disposable
GitHub-hosted Mac. Changes to the workflow or `tests/browser/` trigger it on
push. The default job uses Intel. If the job cannot acquire a runner, use
**Run workflow** on the same ref and select Apple silicon. Both hosts run
the same checks. See `environment.json` for the commit, architecture, OS and
SafariDriver version. Diagnose failures on the runner.
Do not launch or control local Safari without the specific request and
focus-interference authorization described in [AGENTS.md](../../AGENTS.md).

The job builds the static release and runs the fixed-origin
[Safari runner](../../tests/browser/safari-workflow.py) against
`http://127.0.0.1:3323` on `/`, `/en` and `/zh-hans`. Check the uploaded
evidence for the Safari version, source fingerprint, all 78 cases, the input
probe and three trusted Shift+ArrowDown sequences. Confirm matching run IDs,
session closure and driver shutdown. Artifacts include screenshots, exports
and failure diagnostics. Preserve the evidence before it expires.

On a fresh hosted Mac, SafariDriver launches the browser when creating its
first session. If that request times out, the runner stops the driver and
restarts Safari before retrying. Three consecutive timeouts
without progress fail the run. Inspect `driverRecoveries` in `results.json`.

These checks cover policy and lifecycle behavior without launching Safari.

```sh
bun run policy:check
python3 tests/browser/safari_runtime.py --self-test
python3 tests/browser/safari-workflow-runtime-test.py
```

### Panel keyboard checks

- Open the app menu. Up/Down wrap through available menu items, and Home/End
  reach the first/last item. These keys must move focus without opening links
  or the shortcuts panel. Escape closes the menu and restores its trigger.
- On desktop, choose Directed in Settings, close it and reopen it. Initial
  focus must land on Directed. Tab moves to the selected weight option. Arrow
  keys still change radio values. Disabled controls and controls hidden by the
  UI must be skipped. Check forward and backward Tab at the panel boundaries.
- Open Load graph and start typing immediately. Initial focus must preserve an
  already focused input. Close with Escape, confirm focus returns to the
  opener, and reopen using the keyboard. With unsupported-version JSON such
  as `{"version":999}`, Apply must remain disabled while warnings are visible.
- At narrow widths with pointer input, inspect the range selector separately.
  It may be 24px wide while the other toolbar controls remain at least 44px.
  Record the input platform with the screenshots. An in-app desktop preview
  does not establish touch-device coverage.

Run `bun run test focus-navigation panel-dismissal` for the corresponding
nonbrowser checks.

### First-use observation

Label an agent walkthrough as an expert review. First-use observation requires
a real participant. Ask them to draw a five-node cycle, move and recolor a
node, save an editable file and an image, and reload to continue editing.
Then ask them to draw a graph from this input.

```text
4 4
1 2
2 3
2 4
3 4
```

Let the participant choose the controls. Record the first action, hesitation,
assistance, completion and their understanding of each export. Distinguish
desktop viewport simulations from physical device observations.

## Playwright checks for human maintainers

Run from the repository root. Install the browser engines you use with
`bunx playwright install chromium` or `bunx playwright install firefox webkit`.
Build the app with `bun run build` and start `bun run serve:out` in a separate
terminal. The commands below use the default static preview port 3123.

### Screenshots and geometry

Use a new directory for each comparison. Run the first capture before the change.
Rebuild and restart the server before the second capture. Use the same options
for both runs, for example `WIDTHS=320,768 HEIGHTS=390,900 THEMES=light,dark LOCALES=ja,en,zh-Hans`.

```sh
review="$(mktemp -d)"
BASE_URL=http://127.0.0.1:3123 OUTPUT_DIR="$review/before" bun scripts/audit/ui-review.mjs
BASE_URL=http://127.0.0.1:3123 OUTPUT_DIR="$review/after" FAIL_ON_FINDINGS=1 bun scripts/audit/ui-review.mjs
INPUT_DIR="$review" bun scripts/audit/ui-review-report.mjs
```

Open `report/index.html` under the comparison directory. Filters and counts
come from the paired manifests. Page errors, missing or duplicate captures,
and remaining off-screen or clipped controls fail the comparison.
`bun run test ui-review-report` tests the report generator without a browser.

### Choose a regression

Pass the root URL for localized runs. The responsive tests cover pointer and
touch profiles. The range selector is pointer-only and may be 24px wide.
Mobile controls otherwise need at least 44×44px.

```sh
BASE_URL=http://127.0.0.1:3123 bun run audit:ui
THEME=dark BASE_URL=http://127.0.0.1:3123 bun run audit:ui
BASE_URL=http://127.0.0.1:3123 bun tests/browser/responsive-ui-regressions.ts
BASE_URL=http://127.0.0.1:3123 bun tests/browser/panel-focus.ts
BASE_URL=http://127.0.0.1:3123 bun tests/browser/ui-workflow.ts
BROWSER=firefox BASE_URL=http://127.0.0.1:3123 bun tests/browser/ui-workflow.ts
BROWSER=webkit BASE_URL=http://127.0.0.1:3123 bun tests/browser/ui-workflow.ts
BASE_URL=http://127.0.0.1:3123 bun tests/browser/sample-catalog.ts
BASE_URL=http://127.0.0.1:3123 bun tests/browser/sample-gallery.ts
```

These checks expect the English editor URL. Choose the one that exercises
the changed behavior. The editor regression covers renderer failures, retry,
fitting, history and gestures.

```sh
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/editor-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/canvas-mode-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/canvas-performance-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/png-preview-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/preview-performance-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/starter-performance-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/export-performance-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/export-rendering-regressions.ts
BASE_URL=http://127.0.0.1:3123/en bun tests/browser/export-line-layout-regressions.ts
```

Use `bun tests/browser/run-dormant-work.mjs` and
`bun tests/browser/run-export-lifecycle.mjs` for isolated React harnesses.
[WebMCP](../../docs/webmcp.md) has a separate preview and synthetic fixtures.

### Static-export headers

Run `BASE_URL=http://127.0.0.1:3123 bun run audit:csp` against the static
preview. It applies `out/_headers`, visits localized pages and a missing route,
and exercises PNG preview. Check for CSP violations, console and page errors.
Stop the preview server when finished.

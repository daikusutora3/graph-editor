# Browser audits

Keep screenshots, exports and measurements outside the repository. Record the
commit, browser version, input method and cases actually exercised. Browser
checks run separately from `bun run check:all`.

## Static preview

Run [the static build](../../docs/development.md#static-build-and-headers)
from the repository root. The preview serves `out/` on `127.0.0.1` and loads
`out/_headers` at startup. Restart it after rebuilding to refresh the CSP hashes.
The server rejects malformed paths and paths that resolve outside `out/`,
including symlink targets. Set `PORT` to override the default port of 3123.

- For the approved in-app preview, use `PORT=3323 node scripts/toolchain.mjs run serve:out`.
- For the [human-run Playwright checks](#playwright-checks-for-human-maintainers),
  use `bun run serve:out` in a separate terminal.

## Agent verification

Follow the [repository policy](../../AGENTS.md) for permitted routes and
operations. Keep the policy hook enabled. Bind an approved [local preview](#static-preview)
route to `localGraphTab` in the in-app browser. Use only the permitted controls.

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
  A desktop preview does not establish touch-device coverage.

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
Start the [static preview](#static-preview). In a separate terminal, set the
preview URL once for the commands below. Adjust the port if needed.

```sh
preview=http://127.0.0.1:3123
```

### Screenshots and geometry

Use a new directory for each comparison. Run the first capture before the change.
Rebuild and restart the server before the second capture. Use the same options
for both runs, for example `WIDTHS=320,768 HEIGHTS=390,900 THEMES=light,dark LOCALES=ja,en,zh-Hans`.

```sh
review="$(mktemp -d)"
BASE_URL="$preview" OUTPUT_DIR="$review/before" bun scripts/audit/ui-review.mjs
BASE_URL="$preview" OUTPUT_DIR="$review/after" FAIL_ON_FINDINGS=1 bun scripts/audit/ui-review.mjs
INPUT_DIR="$review" bun scripts/audit/ui-review-report.mjs
```

Open `report/index.html` under the comparison directory. Filters and counts
come from the paired manifests. Page errors, missing or duplicate captures,
and remaining off-screen or clipped controls fail the comparison.
`bun run test ui-review-report` tests the report generator without a browser.

### Choose a regression

Pass the root URL for localized runs. The responsive tests cover pointer and
touch profiles. The range selector is pointer-only and may be 24px wide.
Other mobile controls need at least 44×44px. Use `THEME=light` or `THEME=dark`
for the UI audit. For the workflow check, set `BROWSER` to `chromium`,
`firefox` or `webkit` and install the chosen engine first.

```sh
THEME=light BASE_URL="$preview" bun run audit:ui
BASE_URL="$preview" bun tests/browser/responsive-ui-regressions.ts
BASE_URL="$preview" bun tests/browser/panel-focus.ts
BROWSER=chromium BASE_URL="$preview" bun tests/browser/ui-workflow.ts
BASE_URL="$preview" bun tests/browser/sample-catalog.ts
BASE_URL="$preview" bun tests/browser/sample-gallery.ts
```

These checks expect the English editor URL. Choose the one that exercises
the changed behavior. The editor regression covers renderer failures, retry,
fitting, history and gestures.

```sh
BASE_URL="$preview/en" bun tests/browser/editor-regressions.ts
BASE_URL="$preview/en" bun tests/browser/canvas-mode-regressions.ts
BASE_URL="$preview/en" bun tests/browser/canvas-performance-regressions.ts
BASE_URL="$preview/en" bun tests/browser/png-preview-regressions.ts
BASE_URL="$preview/en" bun tests/browser/preview-performance-regressions.ts
BASE_URL="$preview/en" bun tests/browser/starter-performance-regressions.ts
BASE_URL="$preview/en" bun tests/browser/export-performance-regressions.ts
BASE_URL="$preview/en" bun tests/browser/export-rendering-regressions.ts
BASE_URL="$preview/en" bun tests/browser/export-line-layout-regressions.ts
```

Use `bun tests/browser/run-dormant-work.mjs` and
`bun tests/browser/run-export-lifecycle.mjs` for isolated React harnesses.
[WebMCP](../../docs/webmcp.md) has a separate preview and synthetic fixtures.

### Static-export headers

Run `BASE_URL="$preview" bun run audit:csp` against the static
preview. It applies `out/_headers`, visits localized pages and a missing route,
and exercises PNG preview. Check for CSP violations, console and page errors.
Stop the preview server when finished.

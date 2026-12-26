# Graph Editor

<p align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="Graph Editor logo" width="112" height="112" />
</p>

<p align="center">
  Create, edit, arrange, and export graph theory diagrams directly in the browser.
</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

Graph Editor is a local-first browser app for turning graph ideas into clean,
editable diagrams. Paste an edge list from a problem statement, start from a
curated sample, adjust the layout, and export the graph as text data or a PNG.

Public app: <https://graph-editor.daikusutora3.workers.dev>

User guide: <https://graph-editor.daikusutora3.workers.dev/en/guide>

## Highlights

- **Fast graph input**: paste edge lists, adjacency lists, adjacency
  matrices, or TikZ code. The importer auto-detects common formats.
- **Draw or write TikZ**: choose **Edit TikZ** in the export panel to see the
  code of your drawing. Drag a node and its coordinates change in the code; edit
  the code and the drawing follows. Your comments and formatting stay.
- **Built for graph theory**: switch between directed/undirected and
  weighted/unweighted modes, change the index base, allow self-loops, and keep
  multi-edges readable.
- **79 ready-made samples**: explore graph families and algorithm examples,
  including 0–1 BFS, negative cycles, matching, bridges, and functional graphs.
  Adjust 21 families, generate reproducible random trees/DAGs/connected graphs,
  search by algorithm or category, and copy contest input directly from a sample.
- **Layout tools**: apply force-directed, BFS, tree, DAG, bipartite, SCC,
  radial, circular, grid, line, concentric, and spread layouts.
- **Export options**: copy or save edge lists, adjacency lists, adjacency
  matrices, TikZ (TeX), PNG images with background and padding controls, and lossless
  JSON that keeps positions, colors, and edge bends.
- **User guide**: documents the formats, layouts, shortcuts, and FAQ in
  [Japanese](https://graph-editor.daikusutora3.workers.dev/guide),
  [English](https://graph-editor.daikusutora3.workers.dev/en/guide), and
  [Simplified Chinese](https://graph-editor.daikusutora3.workers.dev/zh-hans/guide).
- **AI summary**: `/llms.txt` summarises the app for AI assistants.
- **Multilingual UI**: Japanese, English, and Simplified Chinese are supported
  in the app.

## Input and Output Formats

The paste box auto-detects these text formats (or pick one explicitly):

| Format                                | Example                                            |
| ------------------------------------- | -------------------------------------------------- |
| Edge list with `N M` header           | `4 4` / `1 2` / `2 3` / `2 4` / `3 4`              |
| Edge pairs (no header)                | `1 2` / `2 3`                                      |
| Tree edge list (`N` then `N-1` edges) | `4` / `1 2` / `1 3` / `3 4`                        |
| Parent array                          | `4` / `1 1 3`                                      |
| Weighted parent array                 | `4` / `1 5` / `1 3` / `3 2`                        |
| Adjacency list                        | `1: 2 3` / `2: 4`                                  |
| Adjacency matrix                      | `0 1 1` / `1 0 1` / `1 1 0`                        |
| Graph Editor JSON                     | `{ "version": 1, "nodes": [...], "edges": [...] }` |
| TikZ picture or whole TeX document    | `\node (a) at (0,0) {1};` / `\draw (a) -- (b);`    |

Export offers the edge list, adjacency list, adjacency matrix, JSON and TikZ. Only
JSON is lossless: it keeps node positions, colors and manual edge bends, and
importing it restores the graph exactly. TikZ can be opened again as well. It keeps
positions, labels, colors and bends, but not hidden labels or settings such as the
index base. The edge list and adjacency formats carry structure and weights only.

Node labels and edge weights accept at most 256 Unicode code points. Text
imports report the field and line when this limit is exceeded, and reject the
whole input without truncating it. JSON node coordinates must be finite and
within ±1,000,000,000; out-of-range data is rejected without changing the graph.

### Editing as TikZ

Choose **Export → TikZ (TeX) → Edit TikZ** (shortcut `T`) to see the graph as code.
On computers and tablets the code sits beside the drawing; on phones it takes the
whole screen. Both sides describe the same graph and share one undo history.

- Drawing changes only the statements it has to. Your own styles, macros,
  comments and line breaks stay, and the lines of selected elements are
  highlighted.
- Typing changes the drawing after a short pause. While a statement is
  incomplete, the drawing keeps its last state and a message names the line.
- Existing pictures work too: paste one into the code, or load a `.tex` or
  `.tikz` file. `\foreach`, `\newcommand`, scopes, styles, relative positions
  (`right=of a`) and `edge` paths are understood.
- Commands that the canvas cannot show, such as `\fill`, grids or trees written
  with `child`, stay in the code and are counted below it. Dashes and line widths
  stay in the code too, but the canvas draws every line alike.

See [TikZ view](docs/tikz-view.md) for how the two sides are kept in step.

### Using TikZ in LaTeX

Choose **Export → TikZ (TeX)**, then copy the picture or save `graph.tex`.
Add `\usepackage{tikz}` and `\usetikzlibrary{arrows.meta,shapes.misc}` to
your preamble, then place `\input{graph.tex}` inside your document.
Japanese labels need LuaLaTeX with `\usepackage{luatexja}`; other Unicode
characters require suitable fonts and an engine that supports them. A label
such as `$x_1$` is typeset as math; the canvas shows it as typed. All other
special characters are escaped.

TikZ exports positions, visible labels, colors, arrows, weights, parallel
edges, loops and bends as editable drawing commands. It uses a print palette
and TeX fonts; font metrics and automatic routes may differ from the canvas.
Large layouts are fitted to a 12 cm coordinate span. If you have edited the
TikZ code, the export contains your text. Use JSON for backups.

## Quick Start

Select Node **26.15.0** and install Bun **1.4.5** using the
[development setup](docs/development.md#local-setup). The launcher also supports
a checkout-local Bun at `.local-bin/bun`.

```bash
node scripts/toolchain.mjs install --frozen-lockfile
node scripts/toolchain.mjs run dev
```

Open the local URL printed by Next.js, usually `http://localhost:3000`.

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- Cytoscape.js
- Jotai
- Tailwind CSS
- Bun

## Development documentation

Run `node scripts/toolchain.mjs --doctor` to diagnose setup without installing
anything. Use the [change and test map](docs/development.md#code-boundaries)
or `node scripts/toolchain.mjs run test --list` to find a focused check.

See the [documentation index](docs/README.md) for the
[development guide](docs/development.md), validation commands, browser audits,
and historical design records. Run `node scripts/toolchain.mjs run check:all`
before preparing a public build.

## License

MIT License.

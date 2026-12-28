<h1 align="center">
  <img src="./public/brand/graph-editor-logo.webp" alt="" width="36" height="36" />
  Graph Editor
</h1>

<p align="center">
  <strong>Paste an edge list. Get a graph you can edit.</strong><br />
  Drag vertices in your browser, then export a PNG for slides or TikZ for a paper.
</p>

<p align="center">
  <strong><a href="https://graph-editor.daikusutora3.workers.dev/en">Open editor</a></strong> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/en?example=tikz-export">Edit the tree below</a> ·
  <a href="https://graph-editor.daikusutora3.workers.dev/en/guide">User guide</a>
</p>

[![Open the weighted tree in Graph Editor. The highlighted row 3 4 7 connects vertices 3 and 4 with weight 7.](docs/weighted-tree.svg)](https://graph-editor.daikusutora3.workers.dev/en?example=tikz-export)

<p align="center">
  <strong>English</strong> · <a href="./README.ja.md">日本語</a> · <a href="./README.zh-CN.md">简体中文</a>
</p>

## Try a different root

Click the diagram above to experiment without overwriting your own graph.
On a computer, try editing the tree from both the canvas and the TikZ code.

1. Select only vertex **3** and choose **Layout → Tree**. Vertex 3 moves to the top, with 1 and 4 directly below it.
2. Press **T** to open TikZ. Drag vertex **4** and watch the coordinates in its `\node` command change.
3. In the code, change the edge weight from `{7}` to `{9}`. The drawing updates too.

To start from text, paste these four lines into **Load**. The first line gives
the vertex and edge counts. Each remaining line gives two endpoints and a weight.
Check for **N=4, M=3** in the preview, then choose **Apply to graph**.

```text
4 3
1 2 5
1 3 2
3 4 7
```

[Which lines of a contest input should I paste?](https://graph-editor.daikusutora3.workers.dev/en/articles/edge-list) ·
[Put this tree in a LaTeX document](https://graph-editor.daikusutora3.workers.dev/en/articles/tikz-export)

## Explore a graph

Graph Editor is a free tool for drawing graph theory diagrams. Your graph data
stays in your browser.

- **Build a test case.** Search 79 samples for 0–1 BFS, negative cycles, matching, or bridges and copy the edge list. Customize 21 graph families or use a seed to reproduce random trees, DAGs, and connected graphs.
- **Show the structure.** Group vertices by distance with BFS or split a bipartite graph into two columns. Choose from 12 layouts, including tree, DAG, strongly connected components (SCC), and circle.
- **Highlight a path.** Color vertices and edges, then drag overlapping edges apart to bend them. Toggle directed edges and weights, or switch between zero- and one-based numbering. Self-loops and parallel edges are supported.

## Input and output formats

**Load** detects common formats. If the input has more than one interpretation,
choose a format and check the preview.

| Goal                           | Export as                                          | What you get                                                                  |
| ------------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| Resume editing later           | **JSON**                                           | The full graph, including positions, colors, edge bends, and settings         |
| Illustrate a slide or tutorial | **PNG**                                            | The full graph or the viewport, with adjustable background, size, and padding |
| Typeset a figure               | **TikZ** (`.tex`)                                  | Editable positions, visible labels, colors, arrows, weights, and bends        |
| Feed a program                 | **Edge list, adjacency list, or adjacency matrix** | Connections and weights                                                       |

<details>
<summary>All nine input formats and import limits</summary>

Each `/` below stands for a line break.

| Format                      | Example or file                                          |
| --------------------------- | -------------------------------------------------------- |
| Edge list with `N M` header | `4 3` / `1 2 5` / `1 3 2` / `3 4 7`                      |
| Edge pairs without a header | `1 2` / `2 3`                                            |
| Tree edge list              | `4` / `1 2` / `1 3` / `3 4`                              |
| Parent array                | `4` / `1 1 3`                                            |
| Weighted parent array       | `4` / `1 5` / `1 2` / `3 7`                              |
| Adjacency list              | `1: 2 3` / `3: 4`                                        |
| Adjacency matrix            | `0 1 1` / `1 0 1` / `1 1 0`                              |
| Graph Editor JSON           | A `.json` file saved with Export                         |
| TikZ                        | A `tikzpicture` or [TeX file](public/articles/graph.tex) |

A graph can have up to 1,000 vertices and 5,000 edges. Each vertex label and
edge weight can contain up to 256 Unicode code points. For longer fields, text
imports report the field and line and reject the whole input without truncation.
JSON coordinates must be finite and within ±1,000,000,000. Invalid coordinates
leave the current graph unchanged.

</details>

## Editing as TikZ

Choose **Edit TikZ** from the top-left menu or press `T` to work with the drawing
and code side by side. You can also use **Export → Edit TikZ**.
Drag the right edge of the code panel to resize it.
On phones, tap **Graph** or **TikZ** to switch views without losing your draft.
While typing, use the symbol keys below the code. Tap **Done** to show the save and copy buttons.
Both views share one undo history.

- The generated setup starts collapsed. Expand it to edit styles and colors.
- Select a vertex or edge to highlight its lines. In Select mode, click a command to select its vertex or edge. Moving a vertex preserves comments, line breaks, and macros.
- Pause typing to update the drawing. If a statement is incomplete, the last valid drawing stays visible and the editor points to the line to fix.
- In the code field, press `⌘S` or `Ctrl+S` to save the current text as a `.tex` file, including unfinished edits. **Export** uses the last code applied to the drawing. Press `Esc` to close the field.

<details>
<summary>Open an existing picture or use TikZ in LaTeX</summary>

Paste code or select a `.tex` or `.tikz` file in **Load**, then choose **Open graph and code**.
For a whole manuscript, **Copy TikZ** copies the first `tikzpicture` and **Save document** keeps the surrounding text and later pictures.
The editor understands
`\foreach`, `\newcommand`, scopes, styles, relative positions (`right=of a`), and
`edge` paths. Commands the canvas cannot display, such as `\fill`, grids, and
`child` trees, stay in the code and are counted below it. Dashes and line widths
also stay in the code but look uniform on the canvas.
[How the two views stay in sync](docs/tikz-view.md) (Japanese)

To insert a new drawing directly, use **Copy TikZ**. To keep it in a separate file,
save `graph.tex` from **Export → TikZ (TeX)**. Use **Copy preamble** to add these lines to your preamble
and place `\input{graph.tex}` where the figure belongs.

```tex
\usepackage{tikz}
\usetikzlibrary{arrows.meta,shapes.misc}
```

For Japanese labels, use LuaLaTeX with `\usepackage{luatexja}`. Other Unicode
text needs a compatible engine and fonts. A label like `$x_1$` appears as typed
on the canvas and as math in TeX. Other special characters are escaped.
Generated figures use a print palette, TeX fonts, and a coordinate span of up to
12 cm. Text widths and automatic edge routes may differ from the canvas.

If you edited the code, the export contains your text. Save **JSON** as well
to restore hidden labels and settings such as the index base.

</details>

## Local development

Follow the [setup guide](docs/development.md#local-setup) to install the pinned
Node and Bun versions and start the editor. The [code and test map](docs/development.md#code-boundaries)
points to a focused check for each area. See [verification options](docs/development.md#choose-checks-for-the-change)
for the full build.

[Documentation index](docs/README.md) · [llms.txt](public/llms.txt)

## License

[MIT](LICENSE)

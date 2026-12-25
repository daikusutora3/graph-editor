import { serializeGraphModel } from "../../features/graph-editor/core/graph/graph-json";
import { formatImportWarning } from "../../features/graph-editor/i18n/import-warning-messages";
import { SUPPORTED_LOCALES } from "../../features/graph-editor/i18n/locale";
import { exportGraph } from "../../features/graph-editor/io/export-graph";
import { analyzeGraphInput } from "../../features/graph-editor/io/import-analysis";
import { IMPORT_FORMAT_EXAMPLES } from "../../features/graph-editor/io/import-examples";
import { evaluateGraphInput } from "../../features/graph-editor/io/import-graph";
import type { ImportFormat } from "../../features/graph-editor/io/import-utils";
import { createVerification } from "./harness";
import { AUTOMATON, HANDWRITTEN } from "./tikz-fixtures";

const { expect, finish } = createVerification("TikZ import");

const DOCUMENT = String.raw`\documentclass{article}
\usepackage{tikz}
\begin{document}
Two nodes:
\begin{tikzpicture}
  \node (a) at (0,0) {a};
  \node (b) at (1,0) {b};
  \draw[->] (a) -- (b);
\end{tikzpicture}
\end{document}
`;

// What is recognized by itself, with the number of its nodes and edges.
for (const [title, text, nodes, edges] of [
  ["the example", IMPORT_FORMAT_EXAMPLES.tikz, 3, 2],
  ["a whole document", DOCUMENT, 2, 1],
  ["a picture with loops", AUTOMATON, 4, 6],
  [
    "commands without a picture around them",
    String.raw`\node (a) at (0,0) {a}; \node (b) at (1,0) {b};`,
    2,
    0,
  ],
  [
    "a path with nodes on it",
    String.raw`\path (0,0) node (a) {a} -- (1,0) node (b) {b};`,
    2,
    0,
  ],
] as const) {
  const { analysis, result } = evaluateGraphInput(text);
  expect(
    result.formatKind === "tikz" &&
      result.model.nodes.length === nodes &&
      result.model.edges.length === edges,
    `${title} should be read as ${nodes} nodes and ${edges} edges, not ${result.formatKind} with ${result.model.nodes.length} and ${result.model.edges.length}`,
  );
  expect(
    analysis.status === "detected" &&
      analysis.recommendedFormat === "tikz" &&
      analysis.candidates[0]!.nodeCount === nodes &&
      JSON.stringify(analyzeGraphInput(text)) === JSON.stringify(analysis),
    `${title} should be detected with its counts`,
  );
  serializeGraphModel(result.model);
}

// Other formats stay what they are.
for (const [format, text] of Object.entries(IMPORT_FORMAT_EXAMPLES))
  if (format !== "tikz" && format !== "auto")
    expect(
      evaluateGraphInput(text).result.formatKind !== "tikz",
      `the example for ${format} should not be read as TikZ`,
    );
for (const text of [
  "\\alpha \\beta\n\\beta \\gamma",
  "\\nodes \\drawing",
  "a \\b\nb \\c",
])
  expect(
    evaluateGraphInput(text).result.formatKind !== "tikz",
    `${JSON.stringify(text)} should not be read as TikZ`,
  );

{
  // Positions, bends, colors and the kind of graph come along.
  const { model } = evaluateGraphInput(
    String.raw`\begin{tikzpicture}[->]
  \node[fill=red!20] (a) at (0,0) {a};
  \node (b) at (2,1) {b};
  \draw (a) to[bend left] node {4} (b);
  \draw (b) to[loop above] node {5} (b);
\end{tikzpicture}`,
  ).result;
  const [a, b] = model.nodes;
  const [ab, loop] = model.edges;
  expect(
    a!.color === "red" && b!.x - a!.x === 160 && b!.y - a!.y === -80,
    "nodes should keep their places and colors",
  );
  expect(
    (ab!.routing?.bowPx ?? 0) < -50 &&
      loop!.source === loop!.target &&
      loop!.routing?.loopDirectionDeg === 0,
    `edges should keep their bends: ${JSON.stringify(model.edges)}`,
  );
  expect(
    model.settings.directed && model.settings.weighted,
    "arrows and numbers should make a directed, weighted graph",
  );
}

{
  // What the editor exports comes back as the same graph.
  const { model } = evaluateGraphInput(AUTOMATON).result;
  const again = evaluateGraphInput(exportGraph(model, "tikz")).result.model;
  const describe = ({ edges, nodes }: typeof model) =>
    JSON.stringify([
      nodes.map(({ label }) => label),
      edges.map(({ label, source, target }) => [
        label,
        nodes.findIndex(({ id }) => id === source),
        nodes.findIndex(({ id }) => id === target),
      ]),
    ]);
  expect(
    describe(again) === describe(model),
    `an exported graph should come back: ${describe(again)}`,
  );
}

{
  // So does what earlier versions of the editor exported.
  const { model, warnings } = evaluateGraphInput(
    String.raw`\begingroup
\definecolor{ge-paper-stroke}{HTML}{334155}
\definecolor{ge-black-fill}{HTML}{111827}
\definecolor{ge-black-stroke}{HTML}{111827}
\definecolor{ge-red-stroke}{HTML}{B91C1C}
\definecolor{ge-blue-fill}{HTML}{DBEAFE}
\definecolor{ge-blue-stroke}{HTML}{1D4ED8}
\begin{tikzpicture}[x=1cm,y=1cm,
  ge vertex/.style={draw,line width=0.6pt,inner sep=2pt,outer sep=0.3pt,font=\small},
  ge edge/.style={line width=0.6pt},
  ge label/.style={fill=white,text=black,inner sep=1.5pt,font=\small}]
  \node[ge vertex,rounded rectangle,minimum width=0.7625cm,minimum height=0.6cm,fill=ge-blue-fill,draw=ge-blue-stroke,text=black] (v0) at (0,0) {A\_1};
  \node[ge vertex,circle,minimum width=0.6cm,minimum height=0.6cm,fill=ge-black-fill,draw=ge-black-stroke,text=white] (v1) at (2,-1) {B};
  \draw[ge edge,draw=ge-red-stroke,-{Stealth[scale=1]}] (v0.309) .. controls (0.5176,-0.6315) and (1.1843,-0.9648) .. (v1.178) node[ge label,midway] {50\%};
  \draw[ge edge,draw=ge-paper-stroke,-{Stealth[scale=1]}] (v1) to[loop,out=120,in=60,min distance=10mm] node[ge label,midway] {2} (v1);
\end{tikzpicture}
\endgroup
`,
  ).result;
  const seen = [
    ...model.nodes.map(({ color, label, x, y }) => [label, color, x, y]),
    ...model.edges.map(({ color, label, routing }) => [label, color, routing]),
    model.settings.directed,
    warnings.length,
  ];
  const drawn = [
    ["A_1", "blue", 0, 0],
    ["B", "black", 160, 80],
    ["50%", "red", { bowPx: 40 }],
    ["2", undefined, { loopDirectionDeg: 0, loopSweepDeg: 60 }],
    true,
    0,
  ];
  expect(
    JSON.stringify(seen) === JSON.stringify(drawn),
    `an older file should open as it was drawn: ${JSON.stringify(seen)}`,
  );
}

{
  // A picture with something the canvas cannot show still opens.
  const { analysis, result } = evaluateGraphInput(HANDWRITTEN);
  const [warning] = result.warnings;
  expect(
    result.model.nodes.length > 0 &&
      warning?.code === "tikz-not-shown" &&
      warning.count > 0 &&
      analysis.diagnostics[0]!.severity === "warning",
    `commands that are not shown should be counted: ${JSON.stringify(result.warnings)}`,
  );
}

// What is wrong, as an English reader sees it.
const MISTAKES: [
  title: string,
  text: string,
  format: ImportFormat,
  warning: string,
][] = [
  [
    "a missing semicolon",
    String.raw`\begin{tikzpicture}
  \node (a) at (0,0) {a}
  \node (b) at (1,0) {b};
\end{tikzpicture}`,
    "auto",
    "Line 2: ",
  ],
  [
    "an unknown node",
    String.raw`\begin{tikzpicture}
  \node (a) at (0,0) {a};
  \draw (a) -- (z);
\end{tikzpicture}`,
    "auto",
    "Line 3: ",
  ],
  ["a text without a picture", "1 2\n2 3", "tikz", ""],
];
for (const [title, text, format, start] of MISTAKES) {
  const { analysis, result } = evaluateGraphInput(text, { format });
  const [warning] = result.warnings;
  expect(
    result.model.nodes.length === 0 &&
      analysis.status === "invalid" &&
      result.formatKind === "tikz" &&
      warning !== undefined,
    `${title} should not be imported: ${JSON.stringify(result.warnings)}`,
  );
  const messages = SUPPORTED_LOCALES.map((locale) =>
    formatImportWarning(warning!, locale),
  );
  expect(
    messages[SUPPORTED_LOCALES.indexOf("en")]!.startsWith(start) &&
      new Set(messages).size === SUPPORTED_LOCALES.length,
    `${title} should be explained in each language: ${messages.join(" / ")}`,
  );
}

finish();

import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "../../features/graph-editor/core/graph/model";
import {
  exportGraph,
  createGraphExportTask,
  getGraphExportFormat,
  graphExportProblem,
  hasLossyAdjacencyExport,
  type GraphExportFormat,
} from "../../features/graph-editor/io/export-graph";
import { createVerification } from "./harness";

const { expect, finish } = createVerification("TikZ export");
const model: GraphModel = {
  ...createEmptyGraphModel({
    directed: true,
    weighted: true,
    autoEdgeRouting: false,
  }),
  nodes: [
    { id: "unsafe) id", label: "A_1", order: 0, x: -80, y: -40, color: "blue" },
    { id: "b", label: "B", order: 1, x: 80, y: 40, color: "black" },
    { id: "isolated", label: "", order: 2, x: 0, y: 120 },
  ],
  edges: [
    {
      id: "ab",
      source: "unsafe) id",
      target: "b",
      weight: "a b",
      routing: { bowPx: 40, bowT: 0.25 },
    },
    {
      id: "ba",
      source: "b",
      target: "unsafe) id",
      label: "custom",
      weight: "hidden",
      color: "red",
    },
    {
      id: "loop1",
      source: "b",
      target: "b",
      routing: { loopDirectionDeg: -90, loopSweepDeg: 80 },
    },
    { id: "loop2", source: "b", target: "b" },
  ],
};
const before = JSON.stringify(model);
const text = exportGraph(model, "tikz");
expect(JSON.stringify(model) === before, "export must not mutate the graph");
expect(!text.includes("unsafe) id"), "model IDs must not enter TeX syntax");
expect(
  text.includes("(v0) at (0,2) {A\\_1}"),
  "escape labels and start at the corner of the picture",
);
expect(
  text.includes("(B) at (2,1) {B}"),
  "name nodes after their labels and let Y point up",
);
expect(text.includes("(v1) at (1,0) {}"), "retain isolated, blank nodes");
expect(
  text.includes("text=white") && text.includes("draw=ge-red]"),
  "retain colours and contrasting labels",
);
expect(
  text.includes(",-{Stealth}},") &&
    exportGraph(
      { ...model, settings: { ...model.settings, arrowScale: 1.4 } },
      "tikz",
    ).includes(",-{Stealth[scale=1.4]}},"),
  "directed edges need arrows of the chosen size",
);
expect(
  text.includes("{a b}") &&
    text.includes("{custom}") &&
    !text.includes("hidden"),
  "weights allow spaces and custom labels take precedence",
);
expect(
  text.includes(
    "(v0) to[out=-68,in=170,out looseness=0.44,in looseness=1.43] node[ge label] {a b} (B);",
  ),
  "write an off-centre bend with the angles at both ends",
);
const straight = exportGraph(
  {
    ...createEmptyGraphModel({ autoEdgeRouting: false }),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 160, y: 0 },
    ],
    edges: [{ id: "ab", source: "a", target: "b" }],
  },
  "tikz",
);
expect(
  straight.includes("\\draw[ge edge] (A) -- (B);"),
  "straight edges are plain lines between the nodes",
);
expect(
  text.includes("loop,out=220,in=140"),
  "preserve manual loop direction and sweep",
);
expect(
  (text.match(/to\[loop/g) ?? []).length === 2,
  "preserve multiple self-loops",
);
expect(
  graphExportProblem(model, "tikz") === null &&
    !hasLossyAdjacencyExport(model, "tikz"),
  "TeX does not inherit adjacency or weight-token restrictions",
);
expect(
  getGraphExportFormat("tikz").extension === "tex",
  "download as a .tex file",
);
expect(
  exportGraph(createEmptyGraphModel(), "tikz") === "",
  "empty graph keeps copy and save disabled",
);

const literal = String.raw`\input{bad} $ & # % _ ~ ^`;
const escaped = exportGraph(
  {
    ...model,
    nodes: [{ ...model.nodes[0]!, label: literal + "\n日本語" }],
    edges: [],
  },
  "tikz",
);
expect(
  escaped.includes(
    String.raw`\textbackslash{}input\{bad\} \$ \& \# \% \_ \textasciitilde{} \textasciicircum{} ` +
      "日本語",
  ),
  "escape every TeX metacharacter once and preserve Unicode",
);

const named = exportGraph(
  {
    ...createEmptyGraphModel(),
    nodes: ["1", "1", "v0", "x y", "A1", "\u65e5\u672c"].map(
      (label, index) => ({
        id: `node ${index}`,
        label,
        order: index,
        x: index * 80,
        y: 0,
      }),
    ),
  },
  "tikz",
);
expect(
  [...named.matchAll(/\\node\[[^\]]*\] \(([^)]*)\)/g)]
    .map(([, name]) => name)
    .join(" ") === "v1 v2 v0 v3 A1 v4",
  "only a unique label that TikZ accepts names its node",
);
expect(
  named.includes(
    "% Japanese labels need LuaLaTeX with \\usepackage{luatexja}.",
  ) && !text.includes("LuaLaTeX"),
  "Japanese labels say what they need",
);

const hidden = exportGraph(
  {
    ...model,
    settings: {
      ...model.settings,
      directed: false,
      weighted: false,
      showNodeLabels: false,
    },
  },
  "tikz",
);
expect(
  !hidden.includes("A\\_1") &&
    !hidden.includes("{a b}") &&
    !hidden.includes("Stealth"),
  "honour hidden labels and undirected/unweighted settings",
);
expect(
  hidden.includes("{custom}"),
  "explicit edge labels remain visible in unweighted mode",
);

const parallel = exportGraph(
  {
    ...model,
    settings: { ...model.settings, autoEdgeRouting: true },
    edges: [
      { id: "a", source: "unsafe) id", target: "b" },
      { id: "b", source: "unsafe) id", target: "b" },
    ],
  },
  "tikz",
)
  .split("\n")
  .filter((line) => line.includes("\\draw["));
expect(
  parallel.length === 2 &&
    parallel[0]!.includes("to[bend right=19]") &&
    parallel[1]!.includes("to[bend left=19]"),
  "automatic parallel edges bend to both sides",
);

const huge = exportGraph(
  {
    ...model,
    nodes: model.nodes.map((node, index) => ({
      ...node,
      x: 1e9 + index * 1e6,
      y: 1e9,
    })),
    edges: [],
  },
  "tikz",
);
expect(
  huge.includes("(v1) at (12,0)"),
  "large coordinates stay within TeX dimension limits",
);
for (const format of [
  "edge-list",
  "adjacency-list",
  "adjacency-matrix",
  "json",
  "tikz",
] satisfies GraphExportFormat[]) {
  const plain = {
    ...model,
    edges: [{ id: "ab", source: "unsafe) id", target: "b", weight: "7" }],
  };
  expect(
    runExportTask(plain, format) === exportGraph(plain, format),
    `${format} task matches synchronous output`,
  );
}
expect(
  runExportTask(createEmptyGraphModel(), "tikz") === "",
  "empty task yields empty output",
);
const escapedLimit: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: Array.from({ length: 1000 }, (_, index) => ({
    id: `n${index}`,
    order: index,
    label: "\\".repeat(256),
    x: index * 80,
    y: 0,
  })),
};
const loopLabels: GraphModel = {
  ...createEmptyGraphModel({ allowSelfLoops: true, allowMultiEdges: true }),
  nodes: [{ id: "a", label: "long-label-node-000000", order: 0, x: 0, y: 0 }],
  edges: Array.from({ length: 8 }, (_, index) => ({
    id: `loop-${index}`,
    source: "a",
    target: "a",
    label: "loop label",
  })),
};
const loopModelBefore = JSON.stringify(loopLabels);
const enlargedLoops = exportGraph(loopLabels, "tikz");
const loopDistances = [
  ...enlargedLoops.matchAll(/min distance=([\d.]+)mm/g),
].map((match) => Number(match[1]));
expect(
  loopDistances.length === 8 &&
    loopDistances.some((value) => value > 10) &&
    loopDistances.every((value) => value <= 45),
  "TikZ must retain bounded automatic loop enlargement for long labels and pill sources",
);
expect(
  JSON.stringify(loopLabels) === loopModelBefore &&
    enlargedLoops === runExportTask(loopLabels, "tikz"),
  "loop sizing stays transient and synchronous/resumable exports must agree",
);
const manualOnly: GraphModel = {
  ...loopLabels,
  edges: [
    {
      id: "manual",
      source: "a",
      target: "a",
      routing: { loopDirectionDeg: 45, loopSweepDeg: 65 },
    },
  ],
};
expect(
  exportGraph(manualOnly, "tikz").includes(
    "out=77.5,in=12.5,min distance=10mm",
  ),
  "fixed manual loops must preserve their direction, sweep and default print size",
);
for (const exportText of [
  () => exportGraph(escapedLimit, "tikz"),
  () => runExportTask(escapedLimit, "tikz"),
  () => runExportTask(model, "adjacency-list"),
]) {
  let blocked = false;
  try {
    exportText();
  } catch {
    blocked = true;
  }
  expect(blocked, "tasks keep output limits and lossy-adjacency restrictions");
}
finish();

function runExportTask(graph: GraphModel, format: GraphExportFormat) {
  const task = createGraphExportTask(graph, format);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

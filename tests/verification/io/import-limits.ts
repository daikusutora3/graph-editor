import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_INPUT_CHARS,
  GRAPH_MAX_NODES,
} from "@/features/graph-editor/core/graph/graph-limits";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { exportGraph } from "@/features/graph-editor/io/export-graph";
import { formatImportWarning } from "@/features/graph-editor/i18n/import-warning-messages";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import { MAX_IMPORT_ADJACENCY_ENTRIES } from "@/features/graph-editor/io/import-utils";
import { indexedEdge } from "@/tests/fixtures/indexed-graph";
import { createVerification } from "../assertions";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";

const { expect, finish } = createVerification("Import limits");

const limitAdjacencyNodes = Array.from({ length: 101 }, (_, order) => ({
  id: `n${order}`,
  label: String(order),
  order,
  x: order,
  y: 0,
}));
const limitAdjacencyEdges: GraphModel["edges"] = [];
for (
  let source = 0;
  source < 101 && limitAdjacencyEdges.length <= GRAPH_MAX_EDGES;
  source += 1
)
  for (
    let target = source + 1;
    target < 101 && limitAdjacencyEdges.length <= GRAPH_MAX_EDGES;
    target += 1
  )
    limitAdjacencyEdges.push(
      indexedEdge(limitAdjacencyEdges.length, source, target),
    );
for (const edgeCount of [2501, GRAPH_MAX_EDGES]) {
  const model: GraphModel = {
    ...createEmptyGraphModel(),
    nodes: limitAdjacencyNodes,
    edges: limitAdjacencyEdges.slice(0, edgeCount),
  };
  const text = exportGraph(model, "adjacency-list");
  for (const format of ["auto", "adjacency-list"] as const) {
    const imported = evaluateGraphInput(text, { format });
    expect(
      imported.result.status === "success" &&
        imported.result.model.edges.length === edgeCount &&
        imported.analysis.candidates[0]?.edgeCount === edgeCount,
      `${edgeCount} simple undirected edges survive a symmetric adjacency-list round trip with ${format} detection`,
    );
  }
}
const oversizedDirectedAdjacency = exportGraph(
  {
    ...createEmptyGraphModel({ directed: true }),
    nodes: limitAdjacencyNodes,
    edges: limitAdjacencyEdges,
  },
  "adjacency-list",
);
const tooManyAdjacencyEdges = evaluateGraphInput(oversizedDirectedAdjacency, {
  format: "adjacency-list",
  directed: true,
});
expect(
  tooManyAdjacencyEdges.result.status === "failure" &&
    JSON.stringify(tooManyAdjacencyEdges.result.warnings) ===
      JSON.stringify([
        {
          code: "too-large",
          kind: "edges",
          count: GRAPH_MAX_EDGES + 1,
          limit: GRAPH_MAX_EDGES,
        },
      ]),
  "a larger entry budget cannot admit more than 5000 actual directed edges",
);
const entryWarning = evaluateGraphInput(
  "a: b\n".repeat(MAX_IMPORT_ADJACENCY_ENTRIES + 1),
  {
    format: "adjacency-list",
  },
).result.warnings[0]!;
expect(
  entryWarning.code === "too-large" &&
    entryWarning.kind === "adjacency-entries" &&
    formatImportWarning(entryWarning, "en").includes(
      "adjacency list entries",
    ) &&
    formatImportWarning(entryWarning, "ja").includes("隣接リスト要素") &&
    formatImportWarning(entryWarning, "zh-Hans").includes("邻接表项"),
  "repeated entries remain bounded and have an accurate warning in every locale",
);

for (const [format, input] of [
  ["contest-edge-list", "3 2\n1 2 INF\n2 3 ∞"],
  ["weighted-parent-list", "3\n1 INF\n2 ∞"],
] as const) {
  const imported = evaluateGraphInput(input, { format, weighted: true }).result;
  expect(
    imported.model.edges.map((edge) => edge.weight).join(",") === "INF,∞" &&
      imported.warnings.length === 0,
    `${format} should preserve arbitrary weight tokens`,
  );
  for (const exportFormat of ["edge-list", "adjacency-list", "json"] as const) {
    const restored = evaluateGraphInput(
      exportGraph(imported.model, exportFormat),
      {
        weighted: true,
        format:
          exportFormat === "edge-list" ? "contest-edge-list" : exportFormat,
      },
    ).result;
    expect(
      restored.model.edges.map((edge) => edge.weight).join(",") === "INF,∞",
      `${format} text weights should survive ${exportFormat} round trips`,
    );
  }
}

const looseFallback = evaluateGraphInput("0 1\n1 2", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  looseFallback.format === "Edge list",
  "invalid structured edge-list candidates should still fall back to loose edge-list",
);

const completeBipartiteInput = [
  "65 1000",
  ...Array.from({ length: 25 }, (_, leftIndex) =>
    Array.from(
      { length: 40 },
      (_unused, rightIndex) => `${leftIndex + 1} ${25 + rightIndex + 1}`,
    ),
  ).flat(),
].join("\n");
const completeBipartiteImport = evaluateGraphInput(completeBipartiteInput, {
  indexBase: 1,
}).result;

expect(
  completeBipartiteImport.formatKind === "contest-edge-list" &&
    completeBipartiteImport.model.nodes.length === 65 &&
    completeBipartiteImport.model.edges.length === 1000,
  "large structured edge-list should not be misclassified as an oversized adjacency matrix",
);

const oversizedStructuredEdgeList = evaluateGraphInput(
  `${GRAPH_MAX_NODES + 1} 0`,
).result;

expect(
  oversizedStructuredEdgeList.model.nodes.length === 0 &&
    oversizedStructuredEdgeList.warnings[0]?.code === "too-large",
  "structured edge-list import should reject oversized node counts before allocation",
);

const oversizedLooseEdgeList = evaluateGraphInput(
  Array.from(
    { length: GRAPH_MAX_EDGES + 1 },
    (_, index) => `${index} ${index + 1}`,
  ).join("\n"),
).result;

expect(
  oversizedLooseEdgeList.model.edges.length === 0 &&
    oversizedLooseEdgeList.warnings[0]?.code === "too-large",
  "loose edge-list import should reject oversized edge counts before building the graph",
);

const oversizedRawInput = evaluateGraphInput(
  "0 1\n".repeat(Math.ceil(GRAPH_MAX_INPUT_CHARS / 4) + 1),
).result;

expect(
  oversizedRawInput.model.nodes.length === 0 &&
    oversizedRawInput.warnings[0]?.code === "too-large",
  "import should reject oversized raw input before parsing lines",
);

finish();

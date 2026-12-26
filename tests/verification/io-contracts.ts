import { guideExamples } from "../../lib/guide-examples";
import { defaultGraphSettings } from "../../features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "../../features/graph-editor/core/graph/model";
import {
  createGraphExportTask,
  exportGraph,
  graphExportProblem,
  hasLossyAdjacencyExport,
  type GraphExportFormat,
} from "../../features/graph-editor/io/export-graph";
import { formatImportWarning } from "../../features/graph-editor/i18n/import-warning-messages";
import {
  evaluateGraphInput,
  MULTIPLE_FORMATS_AMBIGUITY_WARNING,
  WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING,
} from "../../features/graph-editor/io/import-graph";
import {
  MAX_IMPORT_EDGES,
  MAX_IMPORT_ADJACENCY_ENTRIES,
  MAX_IMPORT_INPUT_CHARS,
  MAX_IMPORT_NODES,
  readLines,
  splitTokens,
} from "../../features/graph-editor/io/import-utils";
import { createVerification } from "./harness";
import {
  analyzeGraphInput,
  analyzeGraphSource,
} from "../../features/graph-editor/io/import-analysis";
import { createImportSource } from "../../features/graph-editor/io/import-source";
import { tryImportAdjacencyList } from "../../features/graph-editor/io/import-adjacency";
import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";

const { expect, finish } = createVerification("IO contract");

for (const input of ["0 1\n1 0", "a: b"]) {
  const evaluation = evaluateGraphInput(input, { format: "json" });
  expect(
    evaluation.result.status === "failure" &&
      evaluation.result.formatKind === "json" &&
      evaluation.analysis.status === "invalid" &&
      evaluation.analysis.recommendedFormat === undefined &&
      evaluation.analysis.candidates.length === 0 &&
      JSON.stringify(evaluation.analysis) ===
        JSON.stringify(analyzeGraphInput(input, { format: "json" })),
    "explicit JSON rejection does not present another text format as detected",
  );
}

for (const [input, expected] of [
  ["", []],
  ["\n\r\n \t\n# comment\n// comment\n", []],
  [
    "\r\n 0 1 # ignored\r\n // blank\r\n2 3// ignored\n\n4 5\r",
    [
      { number: 2, text: "0 1" },
      { number: 4, text: "2 3" },
      { number: 6, text: "4 5" },
    ],
  ],
  [
    "a\rb\nx\ry\n",
    [
      { number: 1, text: "a\rb" },
      { number: 2, text: "x\ry" },
    ],
  ],
  [
    "v# comment// ignored\n w// comment# ignored",
    [
      { number: 1, text: "v" },
      { number: 2, text: "w" },
    ],
  ],
  [
    "α\u2028β\n\u2028\ufeff γ \u00a0\r\n\ud800\n🧭 \udfff",
    [
      { number: 1, text: "α\u2028β" },
      { number: 2, text: "γ" },
      { number: 3, text: "\ud800" },
      { number: 4, text: "🧭 \udfff" },
    ],
  ],
] as const) {
  expect(
    JSON.stringify(readLines(input)) === JSON.stringify(expected),
    "import lines should retain original line numbers, comments, CR/LF and Unicode text",
  );
}

const blankNearLimitInput = "\n".repeat(MAX_IMPORT_INPUT_CHARS - 1);
const blankEvaluation = evaluateGraphInput(blankNearLimitInput);
expect(
  blankEvaluation.result.status === "failure" &&
    blankEvaluation.result.warnings[0]?.code === "empty-input" &&
    JSON.stringify(blankEvaluation.analysis) ===
      JSON.stringify(analyzeGraphInput(blankNearLimitInput)),
  "a near-limit blank import should preserve empty-input analysis and diagnostics",
);
const repeatedSourceEvaluation = evaluateGraphInput(
  "a:\n".repeat(Math.floor(MAX_IMPORT_INPUT_CHARS / 3)),
);
expect(
  repeatedSourceEvaluation.result.status === "success" &&
    repeatedSourceEvaluation.analysis.recommendedFormat === "adjacency-list" &&
    repeatedSourceEvaluation.result.model.nodes.length === 1 &&
    repeatedSourceEvaluation.result.model.nodes[0]?.label === "a" &&
    repeatedSourceEvaluation.result.model.edges.length === 0 &&
    repeatedSourceEvaluation.result.warnings.length === 0,
  "near-limit repeated adjacency sources should remain a valid one-node graph",
);

for (const format of ["auto", "adjacency-list"] as const) {
  const rowCount = 111_111;
  const repeatedTargets = evaluateGraphInput("a: b c d\n".repeat(rowCount), {
    format,
  });
  expect(
    repeatedTargets.result.status === "failure" &&
      JSON.stringify(repeatedTargets.result.warnings) ===
        JSON.stringify([
          {
            code: "too-large",
            kind: "adjacency-entries",
            count: rowCount * 3,
            limit: MAX_IMPORT_ADJACENCY_ENTRIES,
          },
        ]) &&
      (format !== "auto" ||
        (repeatedTargets.analysis.candidates[0]?.nodeCount === 4 &&
          repeatedTargets.analysis.candidates[0]?.edgeCount === undefined)),
    "repeated adjacency rows should retain exact entry-limit diagnostics without materializing an oversized graph",
  );
}

const sharedAdjacencyInput = "a -> b(2)\na -> b(NaN)\na -> b(2)\na -> b(NaN)";
const sharedAdjacencyLines = readLines(sharedAdjacencyInput);
const sharedAdjacencySource = createImportSource(sharedAdjacencyLines);
const sharedAnalysis = JSON.stringify(
  analyzeGraphSource(sharedAdjacencySource),
);
for (const weightKind of ["number", "string", "number"] as const) {
  const options = { weighted: true, weightKind };
  const imported = tryImportAdjacencyList(sharedAdjacencySource, options);
  expect(
    JSON.stringify(imported) ===
      JSON.stringify(
        tryImportAdjacencyList(
          createImportSource(sharedAdjacencyLines),
          options,
        ),
      ) &&
      imported?.model.edges.length === 4 &&
      JSON.stringify(
        imported.warnings.map((warning) =>
          "line" in warning ? warning.line : undefined,
        ),
      ) === JSON.stringify([]) &&
      JSON.stringify(analyzeGraphSource(sharedAdjacencySource)) ===
        sharedAnalysis,
    "reusing a parsed adjacency source across scans preserves options, counts, repeated edges and per-line warnings",
  );
}

for (const separator of [
  " ",
  "\t",
  "\r",
  "\n",
  "\v",
  "\f",
  "\u00a0",
  "\u1680",
  "\u2000",
  "\u2001",
  "\u2002",
  "\u2003",
  "\u2004",
  "\u2005",
  "\u2006",
  "\u2007",
  "\u2008",
  "\u2009",
  "\u200a",
  "\u2028",
  "\u2029",
  "\u202f",
  "\u205f",
  "\u3000",
  "\ufeff",
  ",",
]) {
  expect(
    JSON.stringify(
      splitTokens(`${separator}始点${separator}${separator}終点${separator}`),
    ) === JSON.stringify(["始点", "終点"]),
    `import tokens should split Unicode whitespace/comma U+${separator.charCodeAt(0).toString(16)}`,
  );
}
expect(
  splitTokens("\u0085α\u180e, 🧭,\ud800").join("|") ===
    "\u0085α\u180e|🧭|\ud800" && splitTokens(" , , \t").length === 0,
  "import tokenization should preserve non-whitespace Unicode, astral and lone-surrogate text while dropping empty tokens",
);

for (const input of [
  JSON.stringify(createEmptyGraphModel()),
  "  " + JSON.stringify(createEmptyGraphModel()),
  '{"version":1,"nodes":[],"edges":[],"settings":{}}',
  '{"version":2,"nodes":[],"edges":[],"settings":{}}',
  "{invalid json}",
  '{"version":1,"nodes":[{"id":"a"}],"edges":[]}',
]) {
  for (const format of ["auto", "json"] as const) {
    const evaluation = evaluateGraphInput(input, { format });
    expect(
      JSON.stringify(evaluation.analysis) ===
        JSON.stringify(analyzeGraphInput(input, { format })),
      `${format} JSON import should retain standalone analysis diagnostics`,
    );
  }
}
expect(
  evaluateGraphInput(JSON.stringify(createEmptyGraphModel())).result.status ===
    "empty",
  "empty JSON documents should still import successfully as empty graphs",
);

for (const example of guideExamples) {
  const result = evaluateGraphInput(example.input).result;
  const labels = new Map(
    result.model.nodes.map((node) => [node.id, node.label]),
  );
  expect(
    result.status === "success",
    `${example.id} guide input should import`,
  );
  expect(
    result.warnings.length === 0,
    `${example.id} guide input should be unambiguous`,
  );
  expect(
    result.model.nodes.length === example.nodes.length,
    `${example.id} diagram vertex count`,
  );
  const actual = result.model.edges
    .map((edge) =>
      [
        labels.get(edge.source),
        labels.get(edge.target),
        edge.weight ?? "",
      ].join(":"),
    )
    .sort();
  const expected = example.edges
    .map((edge) =>
      [edge[0], edge[1], edge.length === 3 ? edge[2] : ""].join(":"),
    )
    .sort();
  expect(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${example.id} diagram edges and weights`,
  );
}

const weightedDirectedModel: GraphModel = {
  version: 1,
  nodes: [
    { id: "n0", label: "0", order: 0, x: 0, y: 0 },
    { id: "n1", label: "1", order: 1, x: 120, y: 0 },
    { id: "n2", label: "2", order: 2, x: 240, y: 0 },
  ],
  edges: [
    { id: "e0", source: "n0", target: "n1", weight: "5" },
    { id: "e1", source: "n1", target: "n2", weight: "-3" },
  ],
  settings: {
    ...defaultGraphSettings,
    directed: true,
    weighted: true,
    indexBase: 0,
    weightKind: "number",
  },
};

const plainUndirectedModel: GraphModel = {
  version: 1,
  nodes: [
    { id: "n0", label: "0", order: 0, x: 0, y: 0 },
    { id: "n1", label: "1", order: 1, x: 120, y: 0 },
    { id: "n2", label: "2", order: 2, x: 240, y: 0 },
  ],
  edges: [
    { id: "e0", source: "n0", target: "n1" },
    { id: "e1", source: "n1", target: "n2" },
  ],
  settings: {
    ...defaultGraphSettings,
    directed: false,
    weighted: false,
    indexBase: 0,
  },
};

const relabeledUndirectedModel: GraphModel = {
  ...plainUndirectedModel,
  nodes: [
    { id: "n0", label: "0", order: 0, x: 0, y: 0 },
    { id: "n1", label: "2", order: 1, x: 120, y: 0 },
    { id: "n2", label: "1", order: 2, x: 240, y: 0 },
  ],
  edges: [{ id: "e0", source: "n0", target: "n1" }],
};

const parallelEdgeModel: GraphModel = {
  ...plainUndirectedModel,
  edges: [
    { id: "e0", source: "n0", target: "n1" },
    { id: "e1", source: "n0", target: "n1" },
  ],
};

const flexibleLabelModel: GraphModel = {
  ...plainUndirectedModel,
  nodes: [
    { id: "n0", label: "", order: 0, x: 0, y: 0 },
    { id: "n1", label: "始点", order: 1, x: 120, y: 0 },
    { id: "n2", label: "α 🧭", order: 2, x: 240, y: 0 },
  ],
  edges: [{ id: "e0", source: "n0", target: "n1" }],
  settings: { ...plainUndirectedModel.settings, showNodeLabels: false },
};

for (const format of [
  "edge-list",
  "adjacency-list",
  "adjacency-matrix",
  "json",
] satisfies GraphExportFormat[]) {
  assertRoundTrip(weightedDirectedModel, format);
  assertRoundTrip(plainUndirectedModel, format);
}

{
  const richModel: GraphModel = {
    ...weightedDirectedModel,
    nodes: weightedDirectedModel.nodes.map((node, index) => ({
      ...node,
      x: 17 * index - 40,
      y: -23 * index,
      color: index === 0 ? "blue" : undefined,
    })),
    edges: weightedDirectedModel.edges.map((edge, index) => ({
      ...edge,
      color: index === 0 ? "red" : undefined,
      routing: index === 0 ? { bowPx: 64, bowT: 0.3 } : undefined,
    })),
  };
  const imported = evaluateGraphInput(exportGraph(richModel, "json")).result;

  expect(
    imported.formatKind === "json" && imported.warnings.length === 0,
    "json export should be detected on import without warnings",
  );
  expect(
    JSON.stringify(imported.model) === JSON.stringify(richModel),
    "json round-trip should preserve positions, colours, bends and settings",
  );
}

expect(
  !hasLossyAdjacencyExport(parallelEdgeModel, "edge-list") &&
    hasLossyAdjacencyExport(parallelEdgeModel, "adjacency-list") &&
    hasLossyAdjacencyExport(parallelEdgeModel, "adjacency-matrix"),
  "adjacency exports should warn when parallel edges may not be lossless",
);

expect(
  exportGraph(relabeledUndirectedModel, "edge-list") === "3 1\n0 2",
  "edge-list export should follow unique contiguous numeric node labels",
);

expect(
  exportGraph(relabeledUndirectedModel, "adjacency-list") === "0: 2\n1: \n2: 0",
  "adjacency-list export should order rows and targets by numeric node labels",
);

expect(
  exportGraph(relabeledUndirectedModel, "adjacency-matrix") ===
    "0 0 1\n0 0 0\n1 0 0",
  "adjacency-matrix export should order rows and columns by numeric node labels",
);

const preciseWeightedMatrix: GraphModel = {
  ...weightedDirectedModel,
  settings: { ...weightedDirectedModel.settings, allowSelfLoops: true },
  nodes: [
    { id: "n0", label: "02", order: 0, x: 0, y: 0 },
    { id: "n1", label: "1", order: 2, x: 120, y: 0 },
    { id: "n2", label: "00", order: 1, x: 240, y: 0 },
  ],
  edges: [
    { id: "loop", source: "n0", target: "n0", weight: "2.00" },
    { id: "negative", source: "n0", target: "n1", weight: "-1e2" },
    { id: "default", source: "n1", target: "n2" },
    { id: "fraction", source: "n2", target: "n1", weight: "0.0001" },
  ],
};
expect(
  exportGraph(preciseWeightedMatrix, "adjacency-matrix") ===
    "0 0.0001 0\n1 0 0\n0 -1e2 2.00",
  "matrix export should preserve exact weight tokens, default weights, loops and contiguous numeric labels before node order",
);
expect(
  exportGraph(
    {
      ...preciseWeightedMatrix,
      settings: { ...preciseWeightedMatrix.settings, directed: false },
      edges: [
        ...preciseWeightedMatrix.edges.slice(0, 3),
        { id: "hex-loop", source: "n2", target: "n2", weight: "0x10" },
      ],
    },
    "adjacency-matrix",
  ) === "0x10 1 0\n1 0 -1e2\n0 -1e2 2.00",
  "undirected matrix export should mirror weights without repeating self-loops",
);
expect(
  exportGraph(createEmptyGraphModel(), "adjacency-matrix") === "",
  "an empty matrix export should contain no rows or delimiters",
);

for (const weight of ["0", "-0", "+0", "0.0", "NaN", "Infinity", "-Infinity"]) {
  expectMatrixExportError(
    {
      ...weightedDirectedModel,
      edges: [{ id: "bad", source: "n0", target: "n1", weight }],
    },
    "matrix-weight",
  );
}
expectMatrixExportError(
  {
    ...weightedDirectedModel,
    edges: [...weightedDirectedModel.edges, weightedDirectedModel.edges[0]!],
  },
  "parallel-edges",
);
expectMatrixExportError(
  {
    ...weightedDirectedModel,
    settings: { ...weightedDirectedModel.settings, directed: false },
    edges: [
      { id: "forward", source: "n0", target: "n1", weight: "2" },
      { id: "backward", source: "n1", target: "n0", weight: "3" },
    ],
  },
  "parallel-edges",
);

for (const directed of [false, true]) {
  const ids = ["a", "b\0c", "a\0b", "c"];
  const distinctPairs: GraphModel = {
    ...createEmptyGraphModel({ directed }),
    nodes: ids.map((id, order) => ({
      id,
      label: String(order),
      order,
      x: order * 80,
      y: 0,
    })),
    edges: [
      { id: "first", source: ids[0]!, target: ids[1]! },
      { id: "second", source: ids[2]!, target: ids[3]! },
    ],
  };
  for (const format of ["adjacency-list", "adjacency-matrix"] as const) {
    expect(
      !hasLossyAdjacencyExport(distinctPairs, format) &&
        graphExportProblem(distinctPairs, format) === null,
      `accepted IDs containing NUL remain distinct adjacency pairs for directed=${directed}`,
    );
    if (graphExportProblem(distinctPairs, format) !== null) continue;
    const exported = exportGraph(distinctPairs, format);
    const restored = evaluateGraphInput(exported, { format, directed });
    expect(
      restored.result.status === "success" &&
        restored.result.model.nodes.length === 4 &&
        restored.result.model.edges.length === 2,
      `${format} retains both distinct endpoint pairs for directed=${directed}`,
    );
    const repeated = {
      ...distinctPairs,
      edges: [
        ...distinctPairs.edges,
        { ...distinctPairs.edges[0]!, id: "repeat" },
      ],
    };
    expect(
      hasLossyAdjacencyExport(repeated, format) &&
        graphExportProblem(repeated, format) === "parallel-edges",
      `${format} still rejects actual parallel endpoints for directed=${directed}`,
    );
  }
}

for (const weight of ["tag#1", "a//b", "#foo", "https://x", "//"]) {
  const model: GraphModel = {
    ...weightedDirectedModel,
    settings: { ...weightedDirectedModel.settings, weightKind: "string" },
    edges: [{ id: "text", source: "n0", target: "n1", weight }],
  };
  for (const format of ["edge-list", "adjacency-list"] as const) {
    for (const run of [
      () => exportGraph(model, format),
      () => createGraphExportTask(model, format).next(),
    ]) {
      let error: unknown;
      try {
        run();
      } catch (caught) {
        error = caught;
      }
      expect(
        graphExportProblem(model, format) === "weight-token" &&
          error instanceof Error &&
          error.message === "weight-token",
        `${format} should reject comment markers in weights before producing text: ${weight}`,
      );
    }
  }
  expect(
    graphExportProblem(model, "json") === null &&
      JSON.stringify(
        evaluateGraphInput(exportGraph(model, "json")).result.model,
      ) === JSON.stringify(model),
    `JSON should preserve comment markers in weights: ${weight}`,
  );
  expect(
    graphExportProblem(model, "tikz") === null &&
      exportGraph(model, "tikz").includes("\\begin{tikzpicture}"),
    `TikZ should retain its escaped-label export for comment markers: ${weight}`,
  );
  expect(
    exportGraph(
      { ...model, settings: { ...model.settings, weighted: false } },
      "edge-list",
    ) === "3 1\n0 1",
    "hidden weights should not block unweighted text exports",
  );
}
for (const weight of ["tag/1", "-2", "日本語"]) {
  const model: GraphModel = {
    ...weightedDirectedModel,
    settings: { ...weightedDirectedModel.settings, weightKind: "string" },
    edges: [{ id: "text", source: "n0", target: "n1", weight }],
  };
  for (const format of ["edge-list", "adjacency-list"] as const)
    assertRoundTrip(model, format);
}

const largestPlainMatrix: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: Array.from({ length: 707 }, (_, index) => ({
    id: `n${index}`,
    order: index,
    label: String(index),
    x: index,
    y: 0,
  })),
};
expect(
  exportGraph(largestPlainMatrix, "adjacency-matrix") ===
    Array.from({ length: 707 }, () => Array(707).fill("0").join(" ")).join(
      "\n",
    ),
  "the largest plain matrix within the output limit should retain every zero cell and row delimiter",
);
expectMatrixExportError(
  {
    ...largestPlainMatrix,
    nodes: [
      ...largestPlainMatrix.nodes,
      { id: "extra", label: "707", order: 707, x: 0, y: 0 },
    ],
  },
  "input-limit",
);
expectMatrixExportError(
  {
    ...largestPlainMatrix,
    settings: { ...largestPlainMatrix.settings, weighted: true },
    edges: [
      {
        id: "long-weight",
        source: "n0",
        target: "n1",
        weight: "1" + "0".repeat(255),
      },
    ],
  },
  "input-limit",
);

expect(
  exportGraph(flexibleLabelModel, "edge-list") === "3 1\n0 1",
  "blank, free-text, and hidden node labels should export by stable node order",
);

const weightedAdjacencyList = evaluateGraphInput("0: 1(5)\n1: 2(-3)\n2:", {
  directed: true,
  weighted: true,
  indexBase: 0,
}).result;

expect(
  weightedAdjacencyList.model.edges.map((edge) => edge.weight).join(",") ===
    "5,-3",
  "weighted adjacency-list import should preserve target(weight) values",
);

const arrowAdjacencyList = evaluateGraphInput("0 -> 1\n1 -> 2", {
  indexBase: 0,
}).result;

expect(
  arrowAdjacencyList.format === "Adjacency list" &&
    arrowAdjacencyList.formatKind === "adjacency-list" &&
    arrowAdjacencyList.model.settings.directed &&
    arrowAdjacencyList.model.edges.length === 2,
  "arrow adjacency-list syntax should imply directed import",
);

const repeatedAdjacencySources = evaluateGraphInput(
  "\n: 1(abc)\n0: 1(2) 0(3)\n1: 0(4)\n0:\n",
  { format: "adjacency-list", indexBase: 1 },
).result;
expect(
  repeatedAdjacencySources.status === "partial" &&
    repeatedAdjacencySources.model.settings.indexBase === 1 &&
    repeatedAdjacencySources.model.settings.weighted &&
    repeatedAdjacencySources.model.nodes.map((node) => node.label).join(",") ===
      "0,1" &&
    JSON.stringify(repeatedAdjacencySources.model.edges) ===
      JSON.stringify([
        { id: "e0", source: "n0", target: "n1", weight: "2" },
        { id: "e1", source: "n0", target: "n0", weight: "3" },
      ]) &&
    JSON.stringify(repeatedAdjacencySources.warnings) ===
      JSON.stringify([{ code: "missing-source", line: 2 }]),
  "repeated adjacency sources should preserve encounter order, inferred weights, fallback index base, undirected deduplication and warning line numbers",
);

const ambiguousStructuredEdgeList = evaluateGraphInput("2 1\n0 1", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  ambiguousStructuredEdgeList.format === "Contest edge list" &&
    ambiguousStructuredEdgeList.formatKind === "contest-edge-list" &&
    ambiguousStructuredEdgeList.model.nodes.length === 2,
  "N M shaped input should keep structured edge-list precedence",
);

const twoByTwoMatrix = evaluateGraphInput("0 1\n1 0", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  twoByTwoMatrix.format === "Adjacency matrix" &&
    twoByTwoMatrix.formatKind === "adjacency-matrix" &&
    twoByTwoMatrix.model.nodes.length === 2 &&
    twoByTwoMatrix.model.edges.length === 1,
  "2x2 symmetric binary matrix should import as adjacency matrix",
);

const forcedTwoByTwoMatrix = evaluateGraphInput("0 1\n1 0", {
  format: "adjacency-matrix",
  indexBase: 0,
}).result;

expect(
  forcedTwoByTwoMatrix.format === "Adjacency matrix" &&
    forcedTwoByTwoMatrix.formatKind === "adjacency-matrix" &&
    forcedTwoByTwoMatrix.model.nodes.length === 2 &&
    forcedTwoByTwoMatrix.model.edges.length === 1,
  "forced adjacency-matrix import should accept a 2x2 matrix",
);

const adjacencyMatrixWithLoop = evaluateGraphInput("1 1 1\n1 0 1\n1 1 0", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  adjacencyMatrixWithLoop.format === "Adjacency matrix" &&
    adjacencyMatrixWithLoop.formatKind === "adjacency-matrix" &&
    adjacencyMatrixWithLoop.model.nodes.length === 3 &&
    adjacencyMatrixWithLoop.model.edges.length === 4 &&
    adjacencyMatrixWithLoop.model.edges.some(
      (edge) => edge.source === "n0" && edge.target === "n0",
    ),
  "binary symmetric adjacency matrices with self-loops should not be misread as edge pairs",
);

const directedMatrix = evaluateGraphInput("0 1 0\n0 0 1\n0 0 0", {
  format: "adjacency-matrix",
  indexBase: 0,
}).result;

expect(
  directedMatrix.format === "Adjacency matrix" &&
    directedMatrix.formatKind === "adjacency-matrix" &&
    directedMatrix.model.settings.directed &&
    directedMatrix.model.edges.map((edge) => edge.source).join(",") === "n0,n1",
  "non-symmetric adjacency matrices should infer directed import",
);

const oneIndexedLooseEdgeList = evaluateGraphInput("1 2\n2 3\n3 1", {
  directed: false,
  weighted: false,
  indexBase: 1,
}).result;

expect(
  oneIndexedLooseEdgeList.format === "Edge list" &&
    oneIndexedLooseEdgeList.formatKind === "edge-pairs" &&
    oneIndexedLooseEdgeList.model.nodes.length === 3 &&
    oneIndexedLooseEdgeList.model.edges.length === 3,
  "1-indexed headerless edge-list should import as loose edge-list",
);

const weightedLooseEdgeList = evaluateGraphInput("0 1 5\n1 2 6\n2 3 7", {
  directed: false,
  weighted: true,
  indexBase: 0,
}).result;

expect(
  weightedLooseEdgeList.format === "Edge list" &&
    weightedLooseEdgeList.formatKind === "edge-pairs" &&
    weightedLooseEdgeList.model.nodes.length === 4 &&
    weightedLooseEdgeList.model.edges.map((edge) => edge.weight).join(",") ===
      "5,6,7",
  "weighted 3-column edge-pair lists should not be misread as adjacency matrices",
);

expect(
  formatImportWarning({ code: "weight-not-numeric", line: 2 }, "ja") ===
    "2 行目: 重みは数値で入力してください。" &&
    formatImportWarning(
      { code: "too-large", kind: "nodes", count: 1001, limit: 1000 },
      "zh-Hans",
    ) === "输入过大: 1,001 顶点，上限是 1,000。" &&
    formatImportWarning({ code: "weight-not-numeric", line: 2 }, "en") ===
      "Line 2: weight must be numeric.",
  "import warning display should localize known warnings and preserve English",
);

const forcedSingleEdgePair = evaluateGraphInput("1 2", {
  format: "edge-pairs",
  indexBase: 1,
}).result;

expect(
  forcedSingleEdgePair.format === "Edge list" &&
    forcedSingleEdgePair.formatKind === "edge-pairs" &&
    forcedSingleEdgePair.model.nodes.length === 2 &&
    forcedSingleEdgePair.model.edges.length === 1,
  "forced edge-pairs import should accept a single edge",
);

const oneIndexedStructuredEdgeList = evaluateGraphInput("5 3\n1 5\n2 5\n3 5", {
  directed: false,
  weighted: false,
  indexBase: 0,
}).result;

expect(
  oneIndexedStructuredEdgeList.warnings.length === 0 &&
    oneIndexedStructuredEdgeList.model.settings.indexBase === 1 &&
    oneIndexedStructuredEdgeList.model.nodes
      .map((node) => node.label)
      .join() === "1,2,3,4,5" &&
    oneIndexedStructuredEdgeList.model.edges.length === 3,
  "0-indexed settings should still accept 1-indexed structured edge-list input",
);

const forcedContestEdgeList = evaluateGraphInput("2 1\n1 2", {
  format: "contest-edge-list",
  indexBase: 1,
}).result;

expect(
  forcedContestEdgeList.format === "Contest edge list" &&
    forcedContestEdgeList.model.nodes.length === 2 &&
    forcedContestEdgeList.model.edges.length === 1,
  "forced contest edge-list import should keep N M interpretation",
);

const treeEdgeList = evaluateGraphInput("7\n0 1\n0 2\n1 3\n1 4\n2 5\n2 6", {
  indexBase: 0,
}).result;

expect(
  treeEdgeList.formatKind === "tree-edge-list" &&
    !treeEdgeList.model.settings.directed &&
    treeEdgeList.model.nodes.length === 7 &&
    treeEdgeList.model.edges.length === 6,
  "N followed by N-1 edge rows should import as a tree edge list",
);

const parentList = evaluateGraphInput("7\n1 1 3 2 4 4", {
  indexBase: 1,
}).result;

expect(
  parentList.formatKind === "parent-list" &&
    parentList.model.settings.directed &&
    parentList.model.nodes.length === 7 &&
    parentList.model.edges
      .map((edge) => `${edge.source}->${edge.target}`)
      .join(",") === "n0->n1,n0->n2,n2->n3,n1->n4,n3->n5,n3->n6",
  "N followed by N-1 parents should import as a directed rooted tree",
);

const inferredOneIndexedParentList = evaluateGraphInput("7\n1 1 3 2 4 4", {
  indexBase: 0,
}).result;

expect(
  inferredOneIndexedParentList.formatKind === "parent-list" &&
    inferredOneIndexedParentList.model.settings.indexBase === 1 &&
    inferredOneIndexedParentList.model.edges.every(
      (edge) => edge.source !== edge.target,
    ) &&
    inferredOneIndexedParentList.model.edges
      .map((edge) => `${edge.source}->${edge.target}`)
      .join(",") === "n0->n1,n0->n2,n2->n3,n1->n4,n3->n5,n3->n6",
  "parent-list import should infer 1-indexed parents even when current settings are 0-indexed",
);

const weightedParentList = evaluateGraphInput("5\n1 3\n1 5\n2 2\n2 4", {
  format: "weighted-parent-list",
  indexBase: 1,
}).result;

expect(
  weightedParentList.formatKind === "weighted-parent-list" &&
    weightedParentList.model.settings.directed &&
    weightedParentList.model.settings.weighted &&
    weightedParentList.model.settings.weightKind === "number" &&
    weightedParentList.model.edges
      .map((edge) => `${edge.source}->${edge.target}:${edge.weight}`)
      .join(",") === "n0->n1:3,n0->n2:5,n1->n3:2,n1->n4:4",
  "forced weighted parent-list import should create a directed weighted rooted tree",
);

const singleNodeWeightedParentList = evaluateGraphInput("1", {
  format: "weighted-parent-list",
}).result;

expect(
  singleNodeWeightedParentList.formatKind === "weighted-parent-list" &&
    singleNodeWeightedParentList.model.settings.directed &&
    singleNodeWeightedParentList.model.settings.weighted &&
    singleNodeWeightedParentList.model.settings.indexBase === 1 &&
    singleNodeWeightedParentList.model.nodes.length === 1 &&
    singleNodeWeightedParentList.model.nodes[0]?.label === "1" &&
    singleNodeWeightedParentList.model.edges.length === 0,
  "weighted parent-list import should support a one-node rooted tree",
);

const ambiguousWeightedParentList = evaluateGraphInput(
  "5\n1 3\n1 5\n2 2\n2 4",
  {
    indexBase: 1,
  },
).result;

expect(
  ambiguousWeightedParentList.formatKind === "weighted-parent-list" &&
    ambiguousWeightedParentList.warnings.length === 0,
  "auto import should select weighted parent lists when the same rows do not form a valid tree",
);

const treeAndWeightedParentEvaluation = evaluateGraphInput("3\n1 2\n1 3", {
  indexBase: 1,
});

expect(
  treeAndWeightedParentEvaluation.analysis.status === "ambiguous" &&
    treeAndWeightedParentEvaluation.analysis.candidates
      .slice(0, 2)
      .map((candidate) => candidate.formatKind)
      .join(",") === "tree-edge-list,weighted-parent-list" &&
    treeAndWeightedParentEvaluation.result.warnings.includes(
      WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING,
    ),
  "auto import should expose valid tree and weighted-parent interpretations as ambiguous",
);

const weightedThreeByThreeEvaluation = evaluateGraphInput(
  "0 1 5\n1 2 6\n2 0 7",
  { indexBase: 0 },
);

expect(
  weightedThreeByThreeEvaluation.analysis.status === "ambiguous" &&
    weightedThreeByThreeEvaluation.analysis.candidates
      .slice(0, 2)
      .map((candidate) => candidate.formatKind)
      .join(",") === "adjacency-matrix,edge-pairs" &&
    weightedThreeByThreeEvaluation.result.warnings.includes(
      MULTIPLE_FORMATS_AMBIGUITY_WARNING,
    ),
  "3x3 weighted rows should not silently resolve between matrix and edge-pair interpretations",
);

expect(
  evaluateGraphInput("1 2 5\n2 3 4\n1 3 2", { indexBase: 0 }).analysis
    .status === "ambiguous",
  "a 1-based weighted triangle should not silently become a matrix",
);
expect(
  evaluateGraphInput("0 2 5\n2 0 4\n5 4 0", { indexBase: 0 }).analysis
    .recommendedFormat === "adjacency-matrix" &&
    evaluateGraphInput("0 4 5\n4 0 6\n5 6 0", { indexBase: 0 }).analysis
      .status === "detected",
  "a 3x3 matrix whose first columns cannot be endpoints is still detected",
);

for (const [input, line] of [
  ["4 4\n1 2\n2 3\n3 4\n4 9", 5],
  ["3 3\n1 2\n2 x\n3 1", 3],
] as const) {
  const { analysis, result } = evaluateGraphInput(input, { indexBase: 0 });
  expect(
    analysis.status === "ambiguous" &&
      analysis.recommendedFormat === "contest-edge-list" &&
      analysis.candidates.some(
        (candidate) => candidate.formatKind === "edge-pairs",
      ) &&
      result.warnings.some(
        (warning) => "line" in warning && warning.line === line,
      ),
    `a list with a header and one bad row should point at line ${line}, not read the header as an edge`,
  );
}
for (const input of ["1 2\n2 3\n3 4", "2 3\n1 2\n5 6\n7 8", "4 4\n1 9\n9 8"]) {
  const { analysis } = evaluateGraphInput(input, { indexBase: 0 });
  expect(
    analysis.status === "detected" &&
      analysis.recommendedFormat === "edge-pairs",
    `plain edge pairs should stay detected: ${JSON.stringify(input)}`,
  );
}

const invalidCyclicTree = evaluateGraphInput("4\n1 2\n2 1\n3 4", {
  format: "tree-edge-list",
  indexBase: 1,
}).result;

expect(
  invalidCyclicTree.formatKind === undefined &&
    invalidCyclicTree.model.edges.length === 0,
  "tree edge-list import should reject cycles and disconnected components",
);

const extraAdjacencySeparator = evaluateGraphInput("a: b: c\nb: a", {
  format: "adjacency-list",
}).result;

expect(
  extraAdjacencySeparator.formatKind === undefined &&
    extraAdjacencySeparator.model.edges.length === 0,
  "adjacency-list import should reject unconsumed separators",
);

for (const invalidTreeInput of [
  "3\n1 1\n1 2",
  "4\n1 2\n1 2\n3 4",
  "4\n1 2\n2 3\n3 1",
]) {
  const invalidTree = evaluateGraphInput(invalidTreeInput, {
    format: "tree-edge-list",
    indexBase: 1,
  }).result;
  expect(
    invalidTree.formatKind === undefined &&
      invalidTree.model.edges.length === 0,
    `tree validation should reject invalid input: ${JSON.stringify(invalidTreeInput)}`,
  );
}

const deletedStructuredToken = evaluateGraphInput("4 3\n1 2\n2\n3 4", {
  indexBase: 1,
});

expect(
  deletedStructuredToken.analysis.status === "invalid" &&
    deletedStructuredToken.result.formatKind === undefined,
  "deleting a structured edge token should fail instead of silently switching formats",
);

let fuzzSeed = 0x2f6e2b1;
for (let caseIndex = 0; caseIndex < 250; caseIndex += 1) {
  const lineCount = 1 + nextFuzzInt(8);
  const input = Array.from({ length: lineCount }, () =>
    Array.from({ length: 1 + nextFuzzInt(4) }, () =>
      String(nextFuzzInt(12) - 2),
    ).join(nextFuzzInt(2) === 0 ? " " : ","),
  ).join("\n");
  const fuzzOptions = { indexBase: nextFuzzInt(2) as 0 | 1 };
  const first = evaluateGraphInput(input, fuzzOptions);
  const second = evaluateGraphInput(input, fuzzOptions);
  const firstSignature = JSON.stringify({
    status: first.analysis.status,
    candidates: first.analysis.candidates,
    formatKind: first.result.formatKind,
  });
  const secondSignature = JSON.stringify({
    status: second.analysis.status,
    candidates: second.analysis.candidates,
    formatKind: second.result.formatKind,
  });

  expect(
    firstSignature === secondSignature &&
      first.result.model.nodes.length <= MAX_IMPORT_NODES &&
      first.result.model.edges.length <= MAX_IMPORT_EDGES,
    `detector fuzz case ${caseIndex} should be deterministic and bounded`,
  );
}

function nextFuzzInt(max: number) {
  fuzzSeed = (Math.imul(fuzzSeed, 1_664_525) + 1_013_904_223) >>> 0;
  return fuzzSeed % max;
}

expect(
  formatImportWarning(WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING, "ja") ===
    "重み付き親配列の可能性があります。各行の2つ目の値が辺の重みなら、形式で「重み付き親配列」を選択してください。" &&
    formatImportWarning(WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING, "zh-Hans") ===
      "输入可能是带权父节点列表。如果每行的第二个值是边权，请手动选择“带权父节点列表”格式。",
  "weighted parent-list ambiguity warning should be localized",
);

expect(
  formatImportWarning(MULTIPLE_FORMATS_AMBIGUITY_WARNING, "ja") ===
    "複数の形式として解釈できます。反映する形式を選択してください。" &&
    formatImportWarning(MULTIPLE_FORMATS_AMBIGUITY_WARNING, "zh-Hans") ===
      "输入可按多种图格式解释。应用前请选择一种格式。",
  "generic format ambiguity warning should be localized",
);

const zeroIndexedWeightedParentList = evaluateGraphInput("4\n0 5\n0 6\n2 7", {
  format: "weighted-parent-list",
  indexBase: 0,
}).result;

expect(
  zeroIndexedWeightedParentList.formatKind === "weighted-parent-list" &&
    zeroIndexedWeightedParentList.model.settings.indexBase === 0 &&
    zeroIndexedWeightedParentList.model.edges
      .map((edge) => `${edge.source}->${edge.target}:${edge.weight}`)
      .join(",") === "n0->n1:5,n0->n2:6,n2->n3:7",
  "weighted parent-list import should support 0-indexed parent labels",
);

const invalidWeightedParentSelfLoop = evaluateGraphInput("3\n2 1\n1 2", {
  format: "weighted-parent-list",
  indexBase: 1,
}).result;

expect(
  invalidWeightedParentSelfLoop.formatKind === undefined &&
    invalidWeightedParentSelfLoop.model.edges.length === 0 &&
    invalidWeightedParentSelfLoop.warnings.length > 0,
  "weighted parent-list import should reject self-loops",
);

const invalidWeightedParentCycle = evaluateGraphInput("4\n1 1\n3 2\n2 3", {
  format: "weighted-parent-list",
  indexBase: 1,
}).result;

expect(
  invalidWeightedParentCycle.formatKind === undefined &&
    invalidWeightedParentCycle.model.edges.length === 0 &&
    invalidWeightedParentCycle.warnings.length > 0,
  "weighted parent-list import should reject cycles disconnected from the root",
);

const invalidParentListSelfLoop = evaluateGraphInput("3\n2 1", {
  format: "parent-list",
  indexBase: 1,
}).result;

expect(
  invalidParentListSelfLoop.formatKind === undefined &&
    invalidParentListSelfLoop.model.edges.length === 0 &&
    invalidParentListSelfLoop.warnings.length > 0,
  "parent-list import should reject self-loops",
);

const partialStructuredEdgeList = evaluateGraphInput("3 2\n1 2", {
  directed: false,
  weighted: false,
  indexBase: 1,
}).result;

expect(
  partialStructuredEdgeList.format === "Contest edge list" &&
    partialStructuredEdgeList.model.edges.length === 1 &&
    partialStructuredEdgeList.warnings.length > 0,
  "plausible incomplete N M edge-list should keep structured interpretation with warnings",
);

const partialWeightedStructuredEdgeList = evaluateGraphInput(
  "3 2\n1 2 5\n2 3",
  {
    directed: false,
    weighted: false,
    indexBase: 1,
  },
).result;

expect(
  partialWeightedStructuredEdgeList.format === "Contest edge list" &&
    partialWeightedStructuredEdgeList.model.settings.weighted &&
    partialWeightedStructuredEdgeList.model.edges.length === 1 &&
    partialWeightedStructuredEdgeList.warnings.length > 0,
  "partially malformed weighted structured edge-list should keep weighted interpretation",
);

const importedWithRoutingOff = evaluateGraphInput("1 2\n2 3", {
  directed: false,
  weighted: false,
  indexBase: 1,
  autoEdgeRouting: false,
}).result;

expect(
  importedWithRoutingOff.model.settings.autoEdgeRouting === false,
  "paste import should preserve autoEdgeRouting setting",
);

const nonNumericLooseWeight = evaluateGraphInput("0 1 x", {
  format: "edge-pairs",
  weighted: true,
  indexBase: 0,
}).result;

expect(
  nonNumericLooseWeight.model.edges[0]?.weight === "x" &&
    nonNumericLooseWeight.warnings.length === 0,
  "weighted edge-pairs import should preserve text weights",
);

const nonNumericAdjacencyWeight = evaluateGraphInput("0: 1(x)", {
  format: "adjacency-list",
  weighted: true,
  indexBase: 0,
}).result;

expect(
  nonNumericAdjacencyWeight.model.edges[0]?.weight === "x" &&
    nonNumericAdjacencyWeight.warnings.length === 0,
  "weighted adjacency-list import should preserve text weights",
);

for (const weight of ["tag:1", "a->b", "first:a->last", "a/b", "状態"]) {
  for (const directed of [false, true]) {
    const model: GraphModel = {
      ...plainUndirectedModel,
      edges: [{ ...plainUndirectedModel.edges[0]!, weight }],
      settings: {
        ...plainUndirectedModel.settings,
        directed,
        weighted: true,
        weightKind: "string",
      },
    };
    const text = exportGraph(model, "adjacency-list");
    for (const format of ["auto", "adjacency-list"] as const) {
      const imported = evaluateGraphInput(text, {
        format,
        directed,
        weighted: true,
        weightKind: "string",
      });
      expect(
        imported.result.status === "success" &&
          imported.result.model.edges.length === 1 &&
          imported.result.model.edges[0]?.weight === weight &&
          imported.analysis.candidates[0]?.edgeCount === 1,
        `${format} adjacency lists preserve ${weight} as weight data for directed=${directed}`,
      );
    }
  }
}
for (const input of ["a: b(x:y): c", "a -> b(x->y)->c", "a: b(unclosed:c"]) {
  expect(
    evaluateGraphInput(input, { format: "adjacency-list" }).result.status ===
      "failure",
    "separators outside a complete target weight still reject the entire row",
  );
}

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
  source < 101 && limitAdjacencyEdges.length <= MAX_IMPORT_EDGES;
  source += 1
)
  for (
    let target = source + 1;
    target < 101 && limitAdjacencyEdges.length <= MAX_IMPORT_EDGES;
    target += 1
  )
    limitAdjacencyEdges.push({
      id: `e${limitAdjacencyEdges.length}`,
      source: `n${source}`,
      target: `n${target}`,
    });
for (const edgeCount of [2501, MAX_IMPORT_EDGES]) {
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
          count: MAX_IMPORT_EDGES + 1,
          limit: MAX_IMPORT_EDGES,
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
  `${MAX_IMPORT_NODES + 1} 0`,
).result;

expect(
  oversizedStructuredEdgeList.model.nodes.length === 0 &&
    oversizedStructuredEdgeList.warnings[0]?.code === "too-large",
  "structured edge-list import should reject oversized node counts before allocation",
);

const oversizedLooseEdgeList = evaluateGraphInput(
  Array.from(
    { length: MAX_IMPORT_EDGES + 1 },
    (_, index) => `${index} ${index + 1}`,
  ).join("\n"),
).result;

expect(
  oversizedLooseEdgeList.model.edges.length === 0 &&
    oversizedLooseEdgeList.warnings[0]?.code === "too-large",
  "loose edge-list import should reject oversized edge counts before building the graph",
);

const oversizedRawInput = evaluateGraphInput(
  "0 1\n".repeat(Math.ceil(MAX_IMPORT_INPUT_CHARS / 4) + 1),
).result;

expect(
  oversizedRawInput.model.nodes.length === 0 &&
    oversizedRawInput.warnings[0]?.code === "too-large",
  "import should reject oversized raw input before parsing lines",
);

for (let bits = 0; bits < 512; bits += 1) {
  const values = Array.from({ length: 3 }, (_, source) =>
    Array.from(
      { length: 3 },
      (_unusedTarget, target) => (bits >> (source * 3 + target)) & 1,
    ),
  );
  const input = values.map((row) => row.join(" ")).join("\n");
  const symmetric = values.every((row, source) =>
    row.every((value, target) => value === values[target]?.[source]),
  );
  for (const forceDirected of [false, true]) {
    const directed = forceDirected || !symmetric;
    const expectedEdges = values.flatMap((row, source) =>
      row.flatMap((value, target) =>
        value && (directed || target >= source)
          ? [{ source: `n${source}`, target: `n${target}` }]
          : [],
      ),
    );
    for (const weighted of [false, true]) {
      const result = evaluateGraphInput(input, {
        format: "adjacency-matrix",
        directed: forceDirected,
        weighted,
      }).result;
      expect(
        result.warnings.length === 0 &&
          result.model.nodes.length === 3 &&
          result.model.settings.directed === directed &&
          result.model.settings.weighted === weighted &&
          JSON.stringify(result.model.edges) ===
            JSON.stringify(
              expectedEdges.map((edge, index) => ({
                id: `e${index}`,
                ...edge,
                ...(weighted ? { weight: "1" } : {}),
              })),
            ),
        `binary matrix ${bits} should enumerate edges with directed=${forceDirected}, weighted=${weighted}`,
      );
      expect(
        exportGraph(result.model, "adjacency-matrix") === input,
        `binary matrix ${bits} should export every original cell and delimiter with directed=${forceDirected}, weighted=${weighted}`,
      );
    }
    expect(
      JSON.stringify(
        evaluateGraphInput(input, { directed: forceDirected }).analysis,
      ) ===
        JSON.stringify(analyzeGraphInput(input, { directed: forceDirected })),
      `binary matrix ${bits} should preserve standalone analysis with directed=${forceDirected}`,
    );
  }
}

const nearLimitMatrix = Array.from({ length: 700 }, (_, source) =>
  Array.from({ length: 700 }, (_unusedTarget, target) =>
    Math.abs(source - target) === 1 ? "1" : "0",
  ).join(" "),
).join("\n");
for (const directed of [false, true]) {
  const automatic = evaluateGraphInput(nearLimitMatrix, { directed });
  const explicit = evaluateGraphInput(nearLimitMatrix, {
    format: "adjacency-matrix",
    directed,
  }).result;
  expect(
    automatic.result.status === "success" &&
      automatic.result.model.nodes.length === 700 &&
      automatic.result.model.edges.length === (directed ? 1398 : 699) &&
      JSON.stringify(automatic.result.model) ===
        JSON.stringify(explicit.model) &&
      JSON.stringify(automatic.analysis) ===
        JSON.stringify(analyzeGraphInput(nearLimitMatrix, { directed })),
    `near-input-limit matrix should preserve automatic/explicit results and format evidence with directed=${directed}`,
  );
}

finish();

function expectMatrixExportError(model: GraphModel, problem: string) {
  let caught: unknown;
  try {
    exportGraph(model, "adjacency-matrix");
  } catch (error) {
    caught = error;
  }
  expect(
    caught instanceof Error && caught.message === problem,
    `matrix export should preserve ${problem} rejection`,
  );
}

function assertRoundTrip(model: GraphModel, format: GraphExportFormat) {
  const text = exportGraph(model, format);
  const imported = evaluateGraphInput(text, model.settings).result;
  const context = `${format} ${model.settings.weighted ? "weighted" : "plain"} ${
    model.settings.directed ? "directed" : "undirected"
  }`;

  expect(imported.warnings.length === 0, `${context} should import cleanly`);
  expect(
    graphSignature(imported.model) === graphSignature(model),
    `${context} should round-trip graph structure`,
  );
}

function graphSignature(model: GraphModel) {
  const orderedNodes = [...model.nodes].sort((a, b) => a.order - b.order);
  const labelById = new Map(orderedNodes.map((node) => [node.id, node.label]));
  const edges = model.edges
    .map((edge) => {
      const source = labelById.get(edge.source);
      const target = labelById.get(edge.target);
      const endpoints = model.settings.directed
        ? [source, target]
        : [source, target].sort();

      return [
        endpoints[0],
        endpoints[1],
        model.settings.weighted ? (edge.weight ?? "1") : "",
      ].join("->");
    })
    .toSorted();

  return JSON.stringify({
    directed: model.settings.directed,
    weighted: model.settings.weighted,
    nodes: orderedNodes.map((node) => node.label),
    edges,
  });
}

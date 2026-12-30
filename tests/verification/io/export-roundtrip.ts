import { lineNodes } from "../../fixtures/indexed-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import {
  createGraphExportTask,
  exportGraph,
  graphExportProblem,
  hasLossyAdjacencyExport,
  type GraphExportFormat,
} from "@/features/graph-editor/io/export-graph";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Export roundtrip");

// The JSON round trip compares serialized text, including node key order.
const plainUndirectedModel: GraphModel = {
  ...createEmptyGraphModel({ directed: false, weighted: false, indexBase: 0 }),
  nodes: [
    { id: "n0", label: "0", order: 0, x: 0, y: 0 },
    { id: "n1", label: "1", order: 1, x: 120, y: 0 },
    { id: "n2", label: "2", order: 2, x: 240, y: 0 },
  ],
  edges: [
    { id: "e0", source: "n0", target: "n1" },
    { id: "e1", source: "n1", target: "n2" },
  ],
};
const weightedDirectedModel: GraphModel = {
  ...plainUndirectedModel,
  settings: {
    ...plainUndirectedModel.settings,
    directed: true,
    weighted: true,
    weightKind: "number",
  },
  edges: [
    { ...plainUndirectedModel.edges[0]!, weight: "5" },
    { ...plainUndirectedModel.edges[1]!, weight: "-3" },
  ],
};

const relabeledUndirectedModel: GraphModel = {
  ...plainUndirectedModel,
  nodes: [
    plainUndirectedModel.nodes[0]!,
    { ...plainUndirectedModel.nodes[1]!, label: "2" },
    { ...plainUndirectedModel.nodes[2]!, label: "1" },
  ],
  edges: [plainUndirectedModel.edges[0]!],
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
{
  const model: GraphModel = {
    ...weightedDirectedModel,
    nodes: lineNodes(5),
    edges: [
      { id: "last", source: "n0", target: "n4", weight: "-2.00" },
      { id: "middle", source: "n0", target: "n1", weight: "1e2" },
      { id: "first", source: "n3", target: "n0" },
    ],
  };
  expect(
    exportGraph(model, "adjacency-matrix") ===
      "0 1e2 0 0 -2.00\n0 0 0 0 0\n0 0 0 0 0\n1 0 0 0 0\n0 0 0 0 0" &&
      exportGraph(model, "adjacency-list") ===
        "0: 1(1e2) 4(-2.00)\n1: \n2: \n3: 0(1)\n4: ",
    "sparse exports order targets and retain exact weights, gaps and empty rows",
  );
}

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

function stringWeightGraph(weight: string): GraphModel {
  return {
    ...weightedDirectedModel,
    settings: { ...weightedDirectedModel.settings, weightKind: "string" },
    edges: [{ id: "text", source: "n0", target: "n1", weight }],
  };
}

for (const weight of ["tag#1", "a//b", "#foo", "https://x", "//"]) {
  const model = stringWeightGraph(weight);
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
  const model = stringWeightGraph(weight);
  for (const format of ["edge-list", "adjacency-list"] as const)
    assertRoundTrip(model, format);
}

const largestPlainMatrix: GraphModel = {
  ...createEmptyGraphModel(),
  nodes: lineNodes(707),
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

finish();

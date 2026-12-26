import { formatImportWarning } from "@/features/graph-editor/i18n/import-warning-messages";
import {
  evaluateGraphInput,
  MULTIPLE_FORMATS_AMBIGUITY_WARNING,
  WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING,
} from "@/features/graph-editor/io/import-graph";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Import detection");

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

finish();

import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_NODES,
} from "@/features/graph-editor/core/graph/graph-limits";
import { formatImportWarning } from "@/features/graph-editor/i18n/import-warning-messages";
import {
  evaluateGraphInput,
  MULTIPLE_FORMATS_AMBIGUITY_WARNING,
  WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING,
} from "@/features/graph-editor/io/import-graph";
import { nextSeed } from "@/tests/fixtures/random";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Import validation");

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
      first.result.model.nodes.length <= GRAPH_MAX_NODES &&
      first.result.model.edges.length <= GRAPH_MAX_EDGES,
    `detector fuzz case ${caseIndex} should be deterministic and bounded`,
  );
}

function nextFuzzInt(max: number) {
  fuzzSeed = nextSeed(fuzzSeed);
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

for (const input of ["a: b(x:y): c", "a -> b(x->y)->c", "a: b(unclosed:c"]) {
  expect(
    evaluateGraphInput(input, { format: "adjacency-list" }).result.status ===
      "failure",
    "separators outside a complete target weight still reject the entire row",
  );
}

finish();

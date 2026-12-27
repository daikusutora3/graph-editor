import { GRAPH_MAX_INPUT_CHARS } from "@/features/graph-editor/core/graph/graph-limits";
import { guideExamples } from "@/features/graph-editor/samples/guide-examples";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import {
  MAX_IMPORT_ADJACENCY_ENTRIES,
  readLines,
  splitTokens,
} from "@/features/graph-editor/io/import-utils";
import { createVerification } from "../assertions";
import {
  analyzeGraphInput,
  analyzeGraphSource,
} from "@/features/graph-editor/io/import-analysis";
import { createImportSource } from "@/features/graph-editor/io/import-source";
import { tryImportAdjacencyList } from "@/features/graph-editor/io/import-adjacency";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";

const { expect, finish } = createVerification("Import source contracts");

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

const blankNearLimitInput = "\n".repeat(GRAPH_MAX_INPUT_CHARS - 1);
const blankEvaluation = evaluateGraphInput(blankNearLimitInput);
expect(
  blankEvaluation.result.status === "failure" &&
    blankEvaluation.result.warnings[0]?.code === "empty-input" &&
    JSON.stringify(blankEvaluation.analysis) ===
      JSON.stringify(analyzeGraphInput(blankNearLimitInput)),
  "a near-limit blank import should preserve empty-input analysis and diagnostics",
);
const repeatedSourceEvaluation = evaluateGraphInput(
  "a:\n".repeat(Math.floor(GRAPH_MAX_INPUT_CHARS / 3)),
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

const missingSources = evaluateGraphInput(": b\nb:\n: b\nb:", {
  format: "adjacency-list",
}).result;
expect(
  missingSources.model.nodes.length === 1 &&
    missingSources.model.nodes[0]?.label === "b" &&
    JSON.stringify(missingSources.warnings) ===
      JSON.stringify([
        { code: "missing-source", line: 1 },
        { code: "missing-source", line: 3 },
      ]),
  "repeated missing sources retain physical line numbers and do not hide later bare sources",
);
const longTarget = "界".repeat(257);
const mixed = "a: b\n# skipped\nb: " + longTarget + "\nc -> d";
const mixedWarning = evaluateGraphInput(mixed, {
  format: "adjacency-list",
}).result.warnings[0];
expect(
  mixedWarning?.code === "text-too-long" &&
    mixedWarning.line === 3 &&
    !analyzeGraphInput(mixed).candidates.some(
      (candidate) => candidate.formatKind === "adjacency-list",
    ),
  "an earlier explicit text warning survives a later mixed separator that invalidates detection",
);
const overCap = "a: " + "b ".repeat(MAX_IMPORT_ADJACENCY_ENTRIES + 1);
expect(
  evaluateGraphInput(overCap + "\na: " + longTarget).result.warnings[0]
    ?.code === "text-too-long" &&
    !analyzeGraphInput(overCap + "\na: b:c").recommendedFormat,
  "validation after the entry cap still detects oversized text and malformed target labels",
);
expect(
  analyzeGraphInput("a:b c d")
    .candidates.map((candidate) => candidate.formatKind)
    .join(",") === "adjacency-list,edge-pairs",
  "a separator joined to a target preserves the three-column edge-pairs alternative",
);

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

finish();

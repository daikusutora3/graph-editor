import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

import { evaluateGraphInput as currentEvaluate } from "@/features/graph-editor/io/import-graph";
import type { ImportOptions } from "@/features/graph-editor/io/import-utils";

import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import {
  jsonImportGraph,
  matrix,
  sparsePathMatrix,
  weightedDirectedMatrix,
  largeEdgeList,
} from "../../fixtures/import-inputs";
import { argument } from "../cli";

const reference = argument("--reference");
const evaluate: typeof currentEvaluate = reference
  ? (await import(pathToFileURL(resolve(reference)).href)).evaluateGraphInput
  : currentEvaluate;
const { measure: measureOperation, metrics } = createMeasurements(9, 3);

for (const [name, nodeCount, edgeCount] of [
  ["small JSON", 20, 30],
  ["limits JSON", 1000, 5000],
] as const) {
  const model = jsonImportGraph(nodeCount, edgeCount);
  measure(name, JSON.stringify(model));
}

for (const size of [100, 300, 700]) {
  const input = sparsePathMatrix(size);
  measure(`sparse matrix ${size} automatic`, input);
  measure(`sparse matrix ${size} explicit`, input, {
    format: "adjacency-matrix",
  });
}
const weighted = weightedDirectedMatrix(700);
measure("weighted directed matrix 700 automatic", weighted);
measure("weighted directed matrix 700 explicit", weighted, {
  format: "adjacency-matrix",
});
measure(
  "empty matrix 700 automatic",
  matrix(700, () => "0"),
);
measure(
  "over-edge-limit matrix 100 automatic",
  matrix(100, () => "1"),
);
measure("edge list 1000/5000 automatic", largeEdgeList());
measure(
  "adjacency list 1000/5000 automatic",
  Array.from(
    { length: 1000 },
    (_, source) =>
      `${source} -> ${Array.from(
        { length: 5 },
        (_entry, target) => `${(source + target + 1) % 1000}(1234567890)`,
      ).join(" ")}`,
  ).join("\n"),
);
measure("near-limit blank lines automatic", "\n".repeat(999_999));
measure("near-limit comment lines automatic", "#\n".repeat(499_999));
measure("near-limit repeated source rows automatic", "a:\n".repeat(333_333));
measure(
  "near-limit repeated adjacency targets automatic",
  "a: b c d\n".repeat(111_111),
);
measure(
  "near-limit repeated weighted adjacency targets automatic",
  "a -> b(2) c(3)\n".repeat(66_666),
);
measure(
  "near-limit repeated adjacency targets explicit",
  "a: b c d\n".repeat(111_111),
  { format: "adjacency-list" },
);
measure(
  "near-limit distinct adjacency rows automatic",
  Array.from({ length: 60_000 }, (_, index) => `n${index}: target`).join("\n"),
);
measure(
  "near-limit distinct adjacency rows explicit",
  Array.from({ length: 60_000 }, (_, index) => `n${index}: target`).join("\n"),
  { format: "adjacency-list" },
);
measure(
  "near-limit invalid single-token rows automatic",
  "a\n".repeat(499_999),
);
measure(
  "near-limit over-edge-limit short rows automatic",
  "a b\n".repeat(249_999),
);

const { changed, missing } = reportMetrics(metrics);
if (changed || missing)
  throw new Error("Import output differs from the baseline");

function measure(name: string, input: string, options: ImportOptions = {}) {
  measureOperation(name, () => evaluate(input, options));
}

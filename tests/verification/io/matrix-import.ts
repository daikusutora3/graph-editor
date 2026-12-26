import { exportGraph } from "@/features/graph-editor/io/export-graph";
import { evaluateGraphInput } from "@/features/graph-editor/io/import-graph";
import { createVerification } from "../assertions";
import { analyzeGraphInput } from "@/features/graph-editor/io/import-analysis";

const { expect, finish } = createVerification("Matrix import");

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

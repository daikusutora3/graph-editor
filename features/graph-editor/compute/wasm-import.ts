import { GRAPH_MAX_EDGES, GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { getRustKernelReady, runRustKernel } from "./rust-kernel";
import type { ParsedLine } from "../io/import-utils";
import type { NumericImportMatrix } from "../io/import-types";

const encoder = new TextEncoder();
const headerLength = 5;

export function readRustNumericMatrix(
  lines: ParsedLine[],
): NumericImportMatrix | null {
  const size = lines.length;
  if (!getRustKernelReady() || size < 128 || size > GRAPH_MAX_NODES)
    return null;
  if (lines.some((line) => line.text.includes("\n"))) return null;
  const text = lines.map((line) => line.text).join("\n");

  // The compact kernel already checks each digit and separator. Avoid
  // scanning the same input here, but reject non-integer rows early when
  // they would require allocating the variable-width symmetry table.
  const minimumLength = 2 * size * size - 1;
  if (text.length < minimumLength) return null;
  if (
    text.length > minimumLength &&
    (text.includes(".") ||
      text.includes("e") ||
      text.includes("E") ||
      /[^0-9+,\- \t\r\n\v\f]/.test(text))
  )
    return null;

  const data = new Float64Array(Math.ceil(text.length / 8));
  const { read, written } = encoder.encodeInto(
    text,
    new Uint8Array(data.buffer),
  );
  if (read !== text.length || written !== text.length) return null;
  const capacity = Math.min(size * size, GRAPH_MAX_EDGES * 2);
  const output = runRustKernel(
    "import_integer_matrix",
    [data],
    headerLength + capacity * 3,
    [written, size, capacity],
  );
  if (!output || output[0] !== 1) return null;
  if (typeof performance !== "undefined") {
    performance.clearMarks("graph-compute:import:wasm");
    performance.mark("graph-compute:import:wasm");
  }
  const count = Math.min(output[3]!, capacity);
  return {
    size,
    isSymmetric: output[1] === 1,
    hasWeightedValue: output[2] === 1,
    directedEdgeCount: output[3]!,
    undirectedEdgeCount: output[4]!,
    entries: Array.from({ length: count }, (_, index) => ({
      source: output[headerLength + index * 3]!,
      target: output[headerLength + index * 3 + 1]!,
      value: output[headerLength + index * 3 + 2]!,
    })),
  };
}

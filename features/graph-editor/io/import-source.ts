import { readAdjacencyList } from "./import-adjacency-source";
import { readRustNumericMatrix } from "../compute/wasm-import";
import type { NumericImportMatrix } from "./import-types";
import { readTreeInput, type TreeFormat } from "./import-tree";
import {
  MAX_IMPORT_ADJACENCY_ENTRIES,
  type ImportOptions,
  type ParsedLine,
  splitTokens,
} from "./import-utils";

export function createImportSource(lines: ParsedLine[]) {
  let firstRow: string[] | undefined;
  let rows: string[][] | undefined;
  let matrix: NumericImportMatrix | null | undefined;
  let dataRows: string[][] | undefined;
  const trees: Partial<Record<TreeFormat, ReturnType<typeof readTreeInput>>> =
    {};
  let edgeList: ReturnType<typeof readStructuredEdgeList> | undefined;
  let adjacency: ReturnType<typeof readAdjacencyList> | undefined;
  return {
    lines,
    get adjacencyList() {
      return (adjacency ??= readAdjacencyList(lines));
    },
    get firstRow() {
      return (firstRow ??= splitTokens(lines[0]?.text ?? ""));
    },
    get rows() {
      if (rows) return rows;
      // Parsers only read these tokens. Keep a row for each physical line
      // but split runs of identical rows once, even for oversized inputs.
      let tokens = this.firstRow;
      rows = lines.map(({ text }, index) => {
        if (index && text !== lines[index - 1]!.text)
          tokens = splitTokens(text);
        return tokens;
      });
      return rows;
    },
    get dataRows() {
      return (dataRows ??= this.rows.slice(1));
    },
    readTree(kind: TreeFormat) {
      return (trees[kind] ??= readTreeInput(this, kind));
    },
    get structuredEdgeList() {
      return (edgeList ??= readStructuredEdgeList(this.firstRow, this));
    },
    get matrix() {
      // Two- and three-column inputs can also be edge lists. Share their tokens.
      if (matrix === undefined)
        matrix =
          readRustNumericMatrix(lines) ??
          readNumericMatrix(
            lines,
            lines.length <= 3 ? this.rows : (rows ?? [this.firstRow]),
          );
      return matrix;
    },
  };
}

export type ImportSource = ReturnType<typeof createImportSource>;

type EdgeListSource = { lines: ParsedLine[]; readonly dataRows: string[][] };

export function readStructuredEdgeList(
  header: string[],
  source: EdgeListSource,
) {
  const first = source.lines[0];
  const line = first?.number ?? 1;
  const nodeCount = Number(header[0]);
  const edgeCount = Number(header[1]);
  if (!isStructuredEdgeListHeader(header, source))
    return {
      warning: {
        code: "expected-header",
        line,
        got: first?.text ?? "",
      } as const,
    };
  if (!Number.isInteger(nodeCount) || nodeCount < 0)
    return { warning: { code: "invalid-node-count", line } as const };
  if (!Number.isInteger(edgeCount) || edgeCount < 0)
    return { warning: { code: "invalid-edge-count", line } as const };
  const rows = source.dataRows;
  return {
    nodeCount,
    edgeCount,
    edgeRows: rows.length === edgeCount ? rows : rows.slice(0, edgeCount),
  };
}

// Keep dataRows lazy. A matrix may already have been parsed without JS tokens.
function isStructuredEdgeListHeader(header: string[], source: EdgeListSource) {
  if (header.length === 2) return true;
  return (
    header.length === 3 &&
    header.every((token) => /^\d+$/.test(token)) &&
    source.lines.length - 1 === Number(header[1]) &&
    source.dataRows.every((row) => row.length === 3) &&
    source.dataRows.some((row) => !Number.isFinite(Number(row[2])))
  );
}

export function looksLikeWeightedEdgePairs(
  rows: string[][],
  matrixSize: number,
) {
  let zeroBased = true;
  let oneBased = true;
  for (const row of rows) {
    if (row.length !== 3 || Number(row[2]) === 0) return false;
    for (let index = 0; index < 2; index += 1) {
      const value = Number(row[index]);
      if (!Number.isInteger(value)) return false;
      zeroBased &&= value >= 0 && value < matrixSize;
      oneBased &&= value >= 1 && value <= matrixSize;
    }
  }

  return !zeroBased && !oneBased;
}

export function inferEdgeListWeightKind(
  rows: string[][],
  fallback: ImportOptions["weightKind"],
) {
  return rows.some(
    (row) => row[2] !== undefined && !Number.isFinite(Number(row[2])),
  )
    ? "string"
    : fallback;
}

function readNumericMatrix(
  lines: ParsedLine[],
  rows?: string[][],
): NumericImportMatrix | null {
  const size = lines.length;
  const minWidth = 2 * size - 1;
  if (!size || lines.some(({ text }) => text.length < minWidth)) return null;
  // Save only the upper triangle, and only while symmetry is possible.
  const upper: (Float64Array | undefined)[] = [];
  const entries: NumericImportMatrix["entries"] = [];
  let isSymmetric = true;
  let hasWeightedValue = false;
  let directedEdgeCount = 0;
  let undirectedEdgeCount = 0;
  for (let source = 0; source < size; source += 1) {
    const { text } = lines[source]!;
    // A row of single digits needs no individual strings or number conversions.
    const row =
      rows?.[source] ??
      (text.length === minWidth && /^\d(?:[\s,]\d)*$/.test(text)
        ? null
        : splitTokens(text));
    if (row && row.length !== size) return null;
    const mirrored = upper[source];
    for (let target = 0; target < size; target += 1) {
      const value = row
        ? Number(row[target])
        : text.charCodeAt(2 * target) - 48;
      if (!Number.isFinite(value)) return null;
      if (target < source && value !== (mirrored?.[target] ?? 0))
        isSymmetric = false;
      if (value !== 0) {
        if (isSymmetric && source < target)
          (upper[target] ??= new Float64Array(target))[source] = value;
        directedEdgeCount += 1;
        if (target >= source) undirectedEdgeCount += 1;
        if (value !== 1) hasWeightedValue = true;
        // Counting continues beyond the cap so diagnostics still report totals.
        if (entries.length < MAX_IMPORT_ADJACENCY_ENTRIES)
          entries.push({ source, target, value });
      }
    }
    upper[source] = undefined;
  }
  return {
    size,
    entries,
    isSymmetric,
    hasWeightedValue,
    directedEdgeCount,
    undirectedEdgeCount,
  };
}

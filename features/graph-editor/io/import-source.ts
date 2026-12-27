import { GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { readRustNumericMatrix } from "../compute/wasm-import";
import type { NumericImportMatrix } from "./import-types";
import { readTreeInput, type TreeFormat } from "./import-tree";
import {
  type ImportOptions,
  type ParsedLine,
  splitTokens,
} from "./import-utils";

type AdjacencyRow = {
  separator: string;
  sourceLabel: string;
  targetTokens: string[];

  lastScan: object | undefined;
};

export function createImportSource(lines: ParsedLine[]) {
  let firstRow: string[] | undefined;
  let rows: string[][] | undefined;
  let matrix: NumericImportMatrix | null | undefined;
  let dataRows: string[][] | undefined;
  const trees: Partial<Record<TreeFormat, ReturnType<typeof readTreeInput>>> =
    {};
  let edgeList: ReturnType<typeof readStructuredEdgeList> | undefined;
  const adjacencyRows = new Map<string, AdjacencyRow | null>();
  let previousAdjacencyText: string | undefined;
  let previousAdjacencyRow: AdjacencyRow | null = null;
  return {
    lines,
    readAdjacencyRow(text: string) {
      if (text === previousAdjacencyText) return previousAdjacencyRow;
      let row = adjacencyRows.get(text);
      if (row === undefined) {
        row = readAdjacencyRow(text);

        if (adjacencyRows.size < GRAPH_MAX_NODES) adjacencyRows.set(text, row);
      }
      previousAdjacencyText = text;
      previousAdjacencyRow = row;
      return row;
    },
    get firstRow() {
      return (firstRow ??= splitTokens(lines[0]?.text ?? ""));
    },
    get rows() {
      return (rows ??= lines.map((line, index) =>
        index === 0 ? this.firstRow : splitTokens(line.text),
      ));
    },
    get dataRows() {
      return (dataRows ??= this.rows.slice(1));
    },
    readTree(kind: TreeFormat) {
      return (trees[kind] ??= readTreeInput(this, kind));
    },
    get structuredEdgeList() {
      if (edgeList === undefined)
        edgeList = readStructuredEdgeList(
          this.firstRow,
          this.dataRows,
          lines[0],
        );
      return edgeList;
    },
    get matrix() {
      if (matrix === undefined)
        matrix = readRustNumericMatrix(lines) ?? readNumericMatrix(this.rows);
      return matrix;
    },
  };
}

export type ImportSource = ReturnType<typeof createImportSource>;

export function readStructuredEdgeList(
  header: string[],
  rows: string[][],
  first: ParsedLine | undefined,
) {
  const line = first?.number ?? 1;
  const nodeCount = Number(header[0]);
  const edgeCount = Number(header[1]);
  if (!isStructuredEdgeListHeader(header, rows))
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
  return {
    nodeCount,
    edgeCount,
    edgeRows: rows.length === edgeCount ? rows : rows.slice(0, edgeCount),
  };
}

function isStructuredEdgeListHeader(header: string[], dataRows: string[][]) {
  if (header.length === 2) return true;
  return (
    header.length === 3 &&
    header.every((token) => /^\d+$/.test(token)) &&
    dataRows.length === Number(header[1]) &&
    dataRows.every((row) => row.length === 3) &&
    dataRows.some((row) => !Number.isFinite(Number(row[2])))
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

function readAdjacencyRow(text: string): AdjacencyRow | null {
  const separator = text.match(/->|:/)?.[0];
  if (separator === undefined) return null;
  const separatorIndex = text.indexOf(separator);
  const targetTokens = splitTokens(
    text.slice(separatorIndex + separator.length),
  );

  if (
    targetTokens.some(
      (token) =>
        /->|:/.test(token) && /->|:/.test(parseAdjacencyTarget(token).label),
    )
  )
    return null;
  return {
    separator,
    sourceLabel: text.slice(0, separatorIndex).trim(),
    targetTokens,
    lastScan: undefined,
  };
}

export function parseAdjacencyTarget(token: string) {
  const weightedMatch = token.match(/^(.+)\(([^()]*)\)$/);
  if (!weightedMatch) return { label: token, weight: undefined };
  const [, label = "", weight = ""] = weightedMatch;
  return { label: label.trim(), weight: weight.trim() || "1" };
}

function readNumericMatrix(rows: string[][]): NumericImportMatrix | null {
  const size = rows.length;
  if (size < 1 || rows.some((row) => row.length !== size)) return null;
  const values: number[][] = [];
  let isSymmetric = true;
  let hasWeightedValue = false;
  let directedEdgeCount = 0;
  let undirectedEdgeCount = 0;
  for (let source = 0; source < size; source += 1) {
    const row = rows[source]!;
    const numericRow: number[] = [];
    for (let target = 0; target < size; target += 1) {
      const value = Number(row[target]);
      if (!Number.isFinite(value)) return null;
      numericRow.push(value);
      if (target < source && value !== values[target]?.[source])
        isSymmetric = false;
      if (value !== 0) {
        directedEdgeCount += 1;
        if (target >= source) undirectedEdgeCount += 1;
        if (value !== 1) hasWeightedValue = true;
      }
    }
    values.push(numericRow);
  }
  return {
    size,
    values,
    isSymmetric,
    hasWeightedValue,
    directedEdgeCount,
    undirectedEdgeCount,
  };
}

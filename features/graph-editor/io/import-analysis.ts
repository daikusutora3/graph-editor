import {
  GRAPH_MAX_INPUT_CHARS,
  GRAPH_MAX_JSON_CHARS,
  GRAPH_MAX_NODES,
} from "../core/graph/graph-limits";
import { edgePairKey } from "../core/graph/edge-constraints";
import type { GraphModel } from "../core/graph/model";
import {
  looksLikeGraphJson,
  parseGraphModelJson,
} from "../core/graph/graph-json";
import type {
  ImportAnalysis,
  ImportCandidate,
  ImportFormatKind,
  ImportMatchStrength,
  ImportWarning,
} from "./import-types";
import {
  MAX_IMPORT_ADJACENCY_ENTRIES,
  type ImportOptions,
  readLines,
} from "./import-utils";
import { importCandidate } from "./import-candidates";
import { describeImportWarning } from "./import-warning-text";
import { importTikz, isTikzInput } from "./import-tikz";
import {
  createImportSource,
  looksLikeWeightedEdgePairs,
  parseAdjacencyTarget,
  type ImportSource,
} from "./import-source";
import type { TreeFormat } from "./import-tree";

const strengthRank: Record<ImportMatchStrength, number> = {
  exact: 3,
  strong: 2,
  fallback: 1,
};

const compatibilityOrder: ImportFormatKind[] = [
  "adjacency-matrix",
  "adjacency-list",
  "parent-list",
  "tree-edge-list",
  "contest-edge-list",
  "edge-pairs",
  "weighted-parent-list",
  "json",
  "tikz",
];

export function inspectImportInput(input: string, options: ImportOptions) {
  const jsonInput =
    options.format === "json" ||
    ((options.format ?? "auto") === "auto" && looksLikeGraphJson(input));
  const limit = jsonInput ? GRAPH_MAX_JSON_CHARS : GRAPH_MAX_INPUT_CHARS;
  if (input.length > limit) {
    const warning = {
      code: "too-large",
      kind: "input",
      count: input.length,
      limit,
    } as const;
    return { jsonInput, warning, analysis: failedAnalysis(warning) };
  }
  return { jsonInput };
}

function failedAnalysis(warning: ImportWarning): ImportAnalysis {
  const limit = warning.code === "too-large";
  return {
    status: limit ? "limit" : "invalid",
    candidates: [],
    diagnostics: [
      {
        code: limit
          ? "input-limit"
          : warning.code === "empty-input"
            ? "empty-input"
            : "invalid-format",
        severity: "error",
        message: describeImportWarning(warning),
      },
    ],
  };
}

export function analyzeGraphInput(
  input: string,
  options: ImportOptions = {},
): ImportAnalysis {
  const { analysis, jsonInput } = inspectImportInput(input, options);
  if (analysis) return analysis;
  if (
    jsonInput ||
    (options.format && options.format !== "auto" && looksLikeGraphJson(input))
  ) {
    return analyzeGraphJsonModel(parseGraphModelJson(input));
  }

  if (isTikzInput(input, options)) return importTikz(input, options).analysis;

  const lines = readLines(input);
  return analyzeGraphSource(createImportSource(lines), options);
}

export function analyzeGraphSource(
  source: ImportSource,
  options: ImportOptions = {},
): ImportAnalysis {
  if (!source.lines.length) return failedAnalysis({ code: "empty-input" });

  const candidates = collectCandidates(source, options).sort(
    (left, right) =>
      strengthRank[right.strength] - strengthRank[left.strength] ||
      compatibilityOrder.indexOf(left.formatKind) -
        compatibilityOrder.indexOf(right.formatKind),
  );

  const best = candidates[0];

  if (!best) return failedAnalysis({ code: "unsupported-format" });

  const strongestRank = strengthRank[best.strength];
  const strongest = candidates.filter(
    (candidate) => strengthRank[candidate.strength] === strongestRank,
  );
  const ambiguous = strongest.length > 1;

  return {
    status: ambiguous ? "ambiguous" : "detected",
    recommendedFormat: best.formatKind,
    candidates,
    diagnostics: ambiguous
      ? [
          {
            code: "ambiguous-format",
            severity: "warning",
            message: `Input matches multiple formats: ${strongest
              .map((candidate) => candidate.formatKind)
              .join(", ")}.`,
          },
        ]
      : [],
  };
}

export function analyzeGraphJsonModel(
  model: GraphModel | null,
): ImportAnalysis {
  return model
    ? {
        status: "detected",
        recommendedFormat: "json",
        candidates: [
          importCandidate(
            "json",
            "exact",
            model.nodes.length,
            model.edges.length,
          ),
        ],
        diagnostics: [],
      }
    : failedAnalysis({ code: "invalid-format", formatKind: "json" });
}

function collectCandidates(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate[] {
  return [
    probeAdjacencyList(source, options),
    probeAdjacencyMatrix(source, options),
    probeTree(source, "parent-list"),
    probeTree(source, "tree-edge-list"),
    probeTree(source, "weighted-parent-list"),
    probeStructuredEdgeList(source),
    probeLooseEdgeList(source),
  ].filter((candidate): candidate is ImportCandidate => candidate !== null);
}

function probeAdjacencyList(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate | null {
  let expectedSeparator: string | undefined;
  const labels = new Set<string>();
  const rowScan = {};
  let entryCount = 0;
  const undirectedPairs = new Set<string>();

  for (const line of source.lines) {
    const row = source.readAdjacencyRow(line.text);
    if (
      !row ||
      (expectedSeparator !== undefined && expectedSeparator !== row.separator)
    ) {
      return null;
    }
    expectedSeparator = row.separator;
    const { sourceLabel } = row;
    if (!sourceLabel) {
      return null;
    }

    entryCount += row.targetTokens.length;
    if (row.lastScan === rowScan) continue;
    row.lastScan = rowScan;
    labels.add(sourceLabel);
    for (const token of row.targetTokens) {
      const targetLabel = parseAdjacencyTarget(token).label;
      if (!targetLabel) {
        return null;
      }
      labels.add(targetLabel);
      if (
        !options.directed &&
        expectedSeparator !== "->" &&
        entryCount <= MAX_IMPORT_ADJACENCY_ENTRIES
      )
        undirectedPairs.add(edgePairKey(sourceLabel, targetLabel, false));
    }
  }

  const edgeCount =
    entryCount > MAX_IMPORT_ADJACENCY_ENTRIES
      ? undefined
      : options.directed || expectedSeparator === "->"
        ? entryCount
        : undirectedPairs.size;
  return importCandidate("adjacency-list", "exact", labels.size, edgeCount);
}

function probeAdjacencyMatrix(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate | null {
  const size = source.lines.length;
  if (size < 2 || source.firstRow.length !== size) return null;
  const matrix = source.matrix;
  if (!matrix) return null;
  const { isSymmetric, hasWeightedValue } = matrix;

  if (size === 2 && (hasWeightedValue || (!options.directed && !isSymmetric))) {
    return null;
  }

  if (
    hasWeightedValue &&
    size === 3 &&
    looksLikeWeightedEdgePairs(source.rows, size)
  ) {
    return null;
  }

  return importCandidate(
    "adjacency-matrix",
    "strong",
    size,
    isSymmetric ? matrix.undirectedEdgeCount : matrix.directedEdgeCount,
  );
}

function probeTree(
  source: ImportSource,
  formatKind: TreeFormat,
): ImportCandidate | null {
  if (Number(source.firstRow[0]) > GRAPH_MAX_NODES) return null;
  const tree = source.readTree(formatKind);
  if (!tree?.edges) return null;
  // Explicit weighted imports retain text. Detection requires numeric evidence.
  if (
    formatKind === "weighted-parent-list" &&
    tree.edges.some((edge) => !Number.isFinite(Number(edge.weight)))
  )
    return null;
  return importCandidate(
    formatKind,
    formatKind === "parent-list" ? "exact" : "strong",
    tree.nodeCount,
    tree.edges.length,
  );
}

function probeStructuredEdgeList(source: ImportSource): ImportCandidate | null {
  const list = source.structuredEdgeList;
  if (
    list.warning ||
    source.dataRows.some((row) => row.length < 2 || row.length > 3)
  )
    return null;
  const { nodeCount, edgeCount, edgeRows: dataRows } = list;
  if (edgeCount > 0 && dataRows.length === 0) {
    return null;
  }
  let zeroBased = 0;
  let oneBased = 0;
  for (const row of dataRows) {
    if (endpointsInRange(row, 0, nodeCount - 1)) zeroBased++;
    if (endpointsInRange(row, 1, nodeCount)) oneBased++;
  }
  const validRowCount = Math.max(zeroBased, oneBased);
  const complete = source.lines.length - 1 === edgeCount;
  if (validRowCount < dataRows.length) {
    // The first line still looks like "N M", so a few bad rows should not turn it
    // into an edge. The equal strength makes the user choose between the formats.
    const likelyHeader =
      source.firstRow.length === 2 &&
      complete &&
      validRowCount * 2 >= dataRows.length;
    return likelyHeader
      ? importCandidate(
          "contest-edge-list",
          "fallback",
          nodeCount,
          validRowCount,
        )
      : null;
  }

  return importCandidate(
    "contest-edge-list",
    complete ? "exact" : "strong",
    nodeCount,
    Math.min(edgeCount, source.dataRows.length),
  );
}

function endpointsInRange(
  [left, right]: string[],
  minimum: number,
  maximum: number,
) {
  const from = Number(left);
  const to = Number(right);
  return (
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= minimum &&
    from <= maximum &&
    to >= minimum &&
    to <= maximum
  );
}

function probeLooseEdgeList(source: ImportSource): ImportCandidate | null {
  if (
    source.firstRow.length < 2 ||
    source.firstRow.length > 3 ||
    source.rows.some((row) => row.length < 2 || row.length > 3)
  ) {
    return null;
  }

  const labels = new Set<string>();
  for (const row of source.rows) {
    labels.add(row[0]!);
    labels.add(row[1]!);
  }
  const couldBeWeightedSquareRows =
    source.rows.length === 3 &&
    source.rows.every((row) => row.length === 3) &&
    source.rows.some((row) =>
      row.some((token) => Number(token) !== 0 && Number(token) !== 1),
    ) &&
    (source.rows.every((row) => endpointsInRange(row, 0, 2)) ||
      source.rows.every((row) => endpointsInRange(row, 1, 3)));

  return importCandidate(
    "edge-pairs",
    couldBeWeightedSquareRows ? "strong" : "fallback",
    labels.size,
    source.rows.length,
  );
}

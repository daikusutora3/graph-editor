import { GRAPH_MAX_JSON_CHARS } from "../core/graph/graph-limits";
import { edgePairKey } from "../core/graph/edge-constraints";
import { MAX_IMPORT_ADJACENCY_ENTRIES, MAX_IMPORT_NODES } from "./import-utils";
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
} from "./import-types";
import {
  MAX_IMPORT_INPUT_CHARS,
  type ImportOptions,
  readLines,
} from "./import-utils";
import { importTikz, isTikzInput } from "./import-tikz";
import {
  createImportSource,
  looksLikeWeightedEdgePairs,
  isStructuredEdgeListHeader,
  parseAdjacencyTarget,
  type ImportSource,
} from "./import-source";
import {
  isRootedParentTreeLabels,
  isUndirectedTreeLabels,
} from "./import-tree-validation";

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

export function analyzeGraphInput(
  input: string,
  options: ImportOptions = {},
): ImportAnalysis {
  const inputLimit =
    options.format === "json" ||
    ((options.format ?? "auto") === "auto" && looksLikeGraphJson(input))
      ? GRAPH_MAX_JSON_CHARS
      : MAX_IMPORT_INPUT_CHARS;
  if (input.length > inputLimit) {
    return {
      status: "limit",
      candidates: [],
      diagnostics: [
        {
          code: "input-limit",
          severity: "error",
          message: `Import is too large: ${input.length.toLocaleString("en-US")} input characters, maximum is ${inputLimit.toLocaleString("en-US")}.`,
        },
      ],
    };
  }

  if (options.format === "json" || looksLikeGraphJson(input)) {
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
  const { lines } = source;
  if (lines.length === 0) {
    return {
      status: "invalid",
      candidates: [],
      diagnostics: [
        {
          code: "empty-input",
          severity: "error",
          message: "Empty input.",
        },
      ],
    };
  }

  const candidates = collectCandidates(source, options).sort(
    (left, right) =>
      strengthRank[right.strength] - strengthRank[left.strength] ||
      compatibilityOrder.indexOf(left.formatKind) -
        compatibilityOrder.indexOf(right.formatKind),
  );

  const best = candidates[0];

  if (!best) {
    return {
      status: "invalid",
      candidates: [],
      diagnostics: [
        {
          code: "invalid-format",
          severity: "error",
          message: "Input does not match a supported graph format.",
        },
      ],
    };
  }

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
          {
            formatKind: "json",
            strength: "exact",
            evidence: ["json-document"],
            nodeCount: model.nodes.length,
            edgeCount: model.edges.length,
          },
        ],
        diagnostics: [],
      }
    : {
        status: "invalid",
        candidates: [],
        diagnostics: [
          {
            code: "invalid-format",
            severity: "error",
            message: "Input is not a valid Graph Editor JSON document.",
          },
        ],
      };
}

function collectCandidates(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate[] {
  return [
    probeAdjacencyList(source, options),
    probeAdjacencyMatrix(source, options),
    probeParentList(source, options),
    probeTreeEdgeList(source, options),
    probeWeightedParentList(source, options),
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

  return {
    formatKind: "adjacency-list",
    strength: "exact",
    evidence: ["adjacency-syntax"],
    nodeCount: labels.size,

    edgeCount:
      entryCount > MAX_IMPORT_ADJACENCY_ENTRIES
        ? undefined
        : options.directed || expectedSeparator === "->"
          ? entryCount
          : undirectedPairs.size,
  };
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

  const directed = !isSymmetric;
  const edgeCount = directed
    ? matrix.directedEdgeCount
    : matrix.undirectedEdgeCount;

  return {
    formatKind: "adjacency-matrix",
    strength: "strong",
    evidence: ["square-numeric-matrix"],
    nodeCount: size,
    edgeCount,
  };
}

function probeParentList(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate | null {
  const nodeCount = readSingleCountHeader(source);
  if (nodeCount != null && nodeCount > MAX_IMPORT_NODES) {
    return null;
  }

  if (
    nodeCount == null ||
    nodeCount < 2 ||
    source.lines.length !== 2 ||
    source.rows[1]?.length !== nodeCount - 1
  ) {
    return null;
  }

  const parents = source.rows[1].map(Number);
  if (
    parents.some((value) => !Number.isInteger(value)) ||
    !isRootedParentTreeLabels(parents, nodeCount, options.indexBase)
  ) {
    return null;
  }

  return {
    formatKind: "parent-list",
    strength: "exact",
    evidence: ["parent-row"],
    nodeCount,
    edgeCount: nodeCount - 1,
  };
}

function probeTreeEdgeList(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate | null {
  const nodeCount = readSingleCountHeader(source);
  if (nodeCount != null && nodeCount > MAX_IMPORT_NODES) {
    return null;
  }

  if (nodeCount == null || nodeCount < 1 || source.lines.length !== nodeCount) {
    return null;
  }

  const rows = source.rows.slice(1);
  if (rows.some((row) => row.length !== 2)) return null;
  const endpoints = rows.map(
    ([left, right]) => [Number(left), Number(right)] as const,
  );
  if (
    endpoints.some(
      ([left, right]) => !Number.isInteger(left) || !Number.isInteger(right),
    ) ||
    !isUndirectedTreeLabels(endpoints, nodeCount, options.indexBase)
  ) {
    return null;
  }

  return {
    formatKind: "tree-edge-list",
    strength: "strong",
    evidence: ["tree-edge-rows"],
    nodeCount,
    edgeCount: nodeCount - 1,
  };
}

function probeWeightedParentList(
  source: ImportSource,
  options: ImportOptions,
): ImportCandidate | null {
  const nodeCount = readSingleCountHeader(source);
  if (nodeCount != null && nodeCount > MAX_IMPORT_NODES) {
    return null;
  }

  if (nodeCount == null || nodeCount < 1 || source.lines.length !== nodeCount) {
    return null;
  }

  const rows = source.rows.slice(1);
  if (rows.some((row) => row.length !== 2)) return null;
  const parents = rows.map((row) => Number(row[0]));
  if (
    parents.some((value) => !Number.isInteger(value)) ||
    rows.some((row) => !Number.isFinite(Number(row[1]))) ||
    !isRootedParentTreeLabels(parents, nodeCount, options.indexBase)
  ) {
    return null;
  }

  return {
    formatKind: "weighted-parent-list",
    strength: "strong",
    evidence: ["weighted-parent-rows"],
    nodeCount,
    edgeCount: nodeCount - 1,
  };
}

function probeStructuredEdgeList(source: ImportSource): ImportCandidate | null {
  const header = source.firstRow;
  const nodeCount = Number(header?.[0]);
  const edgeCount = Number(header?.[1]);
  const rows = source.rows.slice(1);
  if (
    !isStructuredEdgeListHeader(header, rows) ||
    !Number.isInteger(nodeCount) ||
    !Number.isInteger(edgeCount) ||
    nodeCount < 0 ||
    edgeCount < 0 ||
    rows.some((row) => row.length < 2 || row.length > 3)
  ) {
    return null;
  }

  const dataRows = rows.slice(0, edgeCount);
  if (edgeCount > 0 && dataRows.length === 0) {
    return null;
  }
  const validRowCount = Math.max(
    countRowsInRange(dataRows, 0, nodeCount - 1),
    countRowsInRange(dataRows, 1, nodeCount),
  );
  const complete = source.lines.length - 1 === edgeCount;
  if (validRowCount < dataRows.length) {
    // The first line still looks like "N M", so a few bad rows should not turn it
    // into an edge. The equal strength makes the user choose between the formats.
    const likelyHeader =
      header.length === 2 && complete && validRowCount * 2 >= dataRows.length;
    return likelyHeader
      ? {
          formatKind: "contest-edge-list",
          strength: "fallback",
          evidence: ["structured-header"],
          nodeCount,
          edgeCount: validRowCount,
        }
      : null;
  }

  return {
    formatKind: "contest-edge-list",
    strength: complete ? "exact" : "strong",
    evidence: ["structured-header"],
    nodeCount,
    edgeCount: Math.min(edgeCount, source.lines.length - 1),
  };
}

function countRowsInRange(rows: string[][], minimum: number, maximum: number) {
  return rows.filter((row) => endpointsInRange(row, minimum, maximum)).length;
}

function endpointsInRange(row: string[], minimum: number, maximum: number) {
  return row.slice(0, 2).every((token) => {
    const value = Number(token);
    return Number.isInteger(value) && value >= minimum && value <= maximum;
  });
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

  return {
    formatKind: "edge-pairs",
    strength: couldBeWeightedSquareRows ? "strong" : "fallback",
    evidence: ["edge-rows"],
    nodeCount: labels.size,
    edgeCount: source.rows.length,
  };
}

function readSingleCountHeader(source: ImportSource) {
  const header = source.firstRow;
  const nodeCount = Number(header?.[0]);
  return header?.length === 1 && Number.isInteger(nodeCount) ? nodeCount : null;
}

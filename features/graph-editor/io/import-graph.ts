import { analysisForRequestedFormat } from "./import-candidates";
import {
  tryImportAdjacencyList,
  tryImportAdjacencyMatrix,
} from "./import-adjacency";
import { importStructuredEdgeList } from "./import-edge-list";
import { tryImportLooseEdgeList } from "./import-loose-edge-list";
import { importTikz, isTikzInput } from "./import-tikz";
import { tryImportTree } from "./import-tree";
import { importFailure, type ImportOptions, readLines } from "./import-utils";
import {
  inspectImportInput,
  analyzeGraphJsonModel,
  analyzeGraphSource,
} from "./import-analysis";
import {
  createImportSource,
  inferEdgeListWeightKind,
  type ImportSource,
} from "./import-source";
import { parseGraphModelJson } from "../core/graph/graph-json";
import type {
  ImportAnalysis,
  ImportEvaluation,
  ImportFormatKind,
  ImportResult,
  ImportWarning,
} from "./import-types";
import type { GraphModel } from "../core/graph/model";

export const WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING: ImportWarning = {
  code: "maybe-weighted-parent-list",
};
export const MULTIPLE_FORMATS_AMBIGUITY_WARNING: ImportWarning = {
  code: "ambiguous-formats",
};

function evaluateGraphInputInternal(
  input: string,
  options: ImportOptions,
): ImportEvaluation {
  const {
    jsonInput,
    warning,
    analysis: limitAnalysis,
  } = inspectImportInput(input, options);
  if (warning)
    return { analysis: limitAnalysis, result: importFailure(warning, options) };

  if (jsonInput) {
    const model = parseGraphModelJson(input);
    const result = importGraphJson(model, options);
    return {
      analysis: analyzeGraphJsonModel(model),
      result,
    };
  }

  const source = createImportSource(readLines(input));

  if (source.lines.length > 0 && isTikzInput(input, options))
    return importTikz(input, options);

  if (source.lines.length === 0) {
    const result = importFailure({ code: "empty-input" }, options);
    return {
      analysis: analyzeGraphSource(source, options),
      result,
    };
  }

  const requestedFormat = options.format ?? "auto";
  if (requestedFormat !== "auto") {
    const result = parseRequestedFormat(source, requestedFormat, options);
    return {
      analysis: analysisForRequestedFormat(requestedFormat, result),
      result,
    };
  }

  const analysis = analyzeGraphSource(source, options);
  const recommendedFormat = analysis.recommendedFormat;
  if (!recommendedFormat) {
    return {
      analysis,
      result: importFailure({ code: "unsupported-format" }, options),
    };
  }

  const detectedResult = parseRequestedFormat(
    source,
    recommendedFormat,
    options,
  );
  const result =
    analysis.status === "ambiguous"
      ? withAmbiguityWarning(detectedResult, analysis)
      : detectedResult;

  return { analysis, result };
}

function parseRequestedFormat(
  source: ImportSource,
  requestedFormat: ImportFormatKind,
  options: ImportOptions,
): ImportResult {
  const formatOptions = { ...options, format: requestedFormat };

  if (requestedFormat === "contest-edge-list") {
    return importStructuredEdgeList(
      source,
      detectStructuredEdgeListOptions(source, formatOptions),
    );
  }

  let result: ImportResult | null;
  switch (requestedFormat) {
    case "adjacency-matrix":
      result = tryImportAdjacencyMatrix(source, formatOptions);
      break;
    case "adjacency-list":
      result = tryImportAdjacencyList(source, formatOptions);
      break;
    case "edge-pairs":
      result = tryImportLooseEdgeList(source, formatOptions);
      break;
    case "tree-edge-list":
    case "parent-list":
    case "weighted-parent-list":
      result = tryImportTree(source, requestedFormat, formatOptions);
      break;
    default:
      return importFailure({ code: "unsupported-format" }, formatOptions);
  }
  return (
    result ??
    importFailure(
      { code: "invalid-format", formatKind: requestedFormat },
      formatOptions,
    )
  );
}

function withAmbiguityWarning(
  detectedResult: ImportResult,
  analysis: ImportAnalysis,
) {
  const strongest = analysis.candidates.filter(
    (candidate) => candidate.strength === analysis.candidates[0]?.strength,
  );
  const weightedParentAmbiguity =
    strongest.some(
      (candidate) => candidate.formatKind === "weighted-parent-list",
    ) &&
    strongest.some((candidate) => candidate.formatKind === "tree-edge-list");
  const warning = weightedParentAmbiguity
    ? WEIGHTED_PARENT_LIST_AMBIGUITY_WARNING
    : MULTIPLE_FORMATS_AMBIGUITY_WARNING;

  return {
    ...detectedResult,
    warnings: [...detectedResult.warnings, warning],
  };
}

function detectStructuredEdgeListOptions(
  source: ImportSource,
  options: ImportOptions,
): ImportOptions {
  if (source.structuredEdgeList.warning) return options;
  const { edgeRows } = source.structuredEdgeList;
  return {
    ...options,
    weighted: edgeRows.some((row) => row.length === 3),
    weightKind: inferEdgeListWeightKind(edgeRows, options.weightKind),
  };
}

function importGraphJson(
  model: GraphModel | null,
  options: ImportOptions,
): ImportResult {
  if (!model) {
    return importFailure(
      { code: "invalid-format", formatKind: "json" },
      { ...options, format: "json" },
      "JSON",
      "json",
    );
  }

  return { model, warnings: [], formatKind: "json", format: "JSON" };
}

export function evaluateGraphInput(
  input: string,
  options: ImportOptions = {},
): ImportEvaluation {
  const evaluation = evaluateGraphInputInternal(input, options);
  const { result, analysis } = evaluation;
  const empty =
    result.model.nodes.length === 0 && result.model.edges.length === 0;
  const status =
    analysis.status === "invalid" ||
    analysis.status === "limit" ||
    (empty && result.warnings.length > 0)
      ? "failure"
      : result.warnings.length > 0
        ? "partial"
        : empty
          ? "empty"
          : "success";
  return { ...evaluation, result: { ...result, status } };
}

import type {
  ImportAnalysis,
  ImportCandidate,
  ImportFormatKind,
  ImportMatchStrength,
  ImportResult,
} from "./import-types";
import { describeImportWarning } from "./import-warning-text";

const evidence: Record<ImportFormatKind, ImportCandidate["evidence"][number]> =
  {
    "adjacency-list": "adjacency-syntax",
    "adjacency-matrix": "square-numeric-matrix",
    "contest-edge-list": "structured-header",
    "parent-list": "parent-row",
    "weighted-parent-list": "weighted-parent-rows",
    "tree-edge-list": "tree-edge-rows",
    "edge-pairs": "edge-rows",
    json: "json-document",
    tikz: "tikz-picture",
  };

export function importCandidate(
  formatKind: ImportFormatKind,
  strength: ImportMatchStrength,
  nodeCount: number,
  edgeCount: number | undefined,
): ImportCandidate {
  return {
    formatKind,
    strength,
    evidence: [evidence[formatKind]],
    nodeCount,
    edgeCount,
  };
}

export function analysisForRequestedFormat(
  format: ImportFormatKind,
  { model, warnings }: ImportResult,
): ImportAnalysis {
  const hasContent =
    warnings.length === 0 || model.nodes.length > 0 || model.edges.length > 0;
  return {
    status: hasContent ? "detected" : "invalid",
    recommendedFormat: hasContent ? format : undefined,
    candidates: hasContent
      ? [
          importCandidate(
            format,
            "exact",
            model.nodes.length,
            model.edges.length,
          ),
        ]
      : [],
    diagnostics: warnings.map((warning) => ({
      code: hasContent ? "partial-import" : "invalid-format",
      severity: hasContent ? "warning" : "error",
      message: describeImportWarning(warning),
    })),
  };
}

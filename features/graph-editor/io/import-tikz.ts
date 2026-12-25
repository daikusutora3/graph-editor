import { createEmptyGraphModel } from "../core/graph/graph-factory";
import type {
  ImportAnalysis,
  ImportEvaluation,
  ImportWarning,
} from "./import-types";
import {
  importFailure,
  readImportSettings,
  type ImportOptions,
} from "./import-utils";
import { describeImportWarning } from "./import-warning-text";
import { lineAt } from "./tikz/tikz-lines";
import { openTikzText, pinEdgeShapes } from "./tikz/tikz-merge";
import type { TikzPicture } from "./tikz/tikz-picture";

const TIKZ_COMMANDS =
  /\\(?:begin\s*\{tikzpicture\}|(?:node|draw|path)(?![a-zA-Z]))/;

export function isTikzInput(
  input: string,
  { format = "auto" }: Pick<ImportOptions, "format">,
) {
  return format === "tikz" || (format === "auto" && TIKZ_COMMANDS.test(input));
}

/** Reads a TikZ picture. What the canvas cannot show is left out of the graph. */
export function importTikz(
  input: string,
  options: ImportOptions,
): ImportEvaluation {
  const { model, picture } = readTikzModel(input, options);
  const warnings = picture.problems.length
    ? problemWarnings(picture)
    : model.nodes.length === 0
      ? [{ code: "invalid-format", formatKind: "tikz" } as const]
      : picture.notices.length
        ? [
            {
              code: "tikz-not-shown",
              count: picture.notices.length,
            } as const,
          ]
        : [];
  const isValid = model.nodes.length > 0;
  return {
    analysis: tikzAnalysis(isValid, warnings, model),
    result: isValid
      ? { model, warnings, formatKind: "tikz", format: "TikZ" }
      : {
          ...importFailure(warnings[0]!, options, "TikZ", "tikz"),
          warnings,
        },
  };
}

function readTikzModel(input: string, options: ImportOptions) {
  const empty = createEmptyGraphModel(readImportSettings(options));
  const { merge, picture } = openTikzText(input, empty);
  return {
    // The canvas has to settle the other edges, but bends show at once.
    model: merge ? pinEdgeShapes(merge.model, merge.shapes, new Map()) : empty,
    picture,
  };
}

function problemWarnings({ problems, text }: TikzPicture): ImportWarning[] {
  return problems.map(({ code, detail, end, start }) => ({
    code: "tikz-problem",
    problem: code,
    detail,
    // Limits are about the whole picture, not about one of its lines.
    ...(end > 0 ? { line: lineAt(text, start) + 1 } : {}),
  }));
}

function tikzAnalysis(
  isValid: boolean,
  warnings: readonly ImportWarning[],
  { edges, nodes }: ImportEvaluation["result"]["model"],
): ImportAnalysis {
  return {
    status: isValid ? "detected" : "invalid",
    recommendedFormat: isValid ? "tikz" : undefined,
    candidates: isValid
      ? [
          {
            formatKind: "tikz",
            strength: "exact",
            evidence: ["tikz-picture"],
            nodeCount: nodes.length,
            edgeCount: edges.length,
          },
        ]
      : [],
    diagnostics: warnings.map((warning) => ({
      code: isValid ? "partial-import" : "invalid-format",
      severity: isValid ? "warning" : "error",
      message: describeImportWarning(warning),
    })),
  };
}

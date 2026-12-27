import { createEmptyGraphModel } from "../core/graph/graph-factory";
import type {
  ImportEvaluation,
  ImportResult,
  ImportWarning,
} from "./import-types";
import {
  importFailure,
  readImportSettings,
  type ImportOptions,
} from "./import-utils";
import { analysisForRequestedFormat } from "./import-candidates";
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
  const result: ImportResult =
    model.nodes.length > 0
      ? { model, warnings, formatKind: "tikz", format: "TikZ" }
      : { ...importFailure(warnings[0]!, options, "TikZ", "tikz"), warnings };
  return { analysis: analysisForRequestedFormat("tikz", result), result };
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

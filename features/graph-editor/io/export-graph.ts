import { GRAPH_MAX_INPUT_CHARS } from "../core/graph/graph-limits";
import { edgePairKey } from "../core/graph/edge-constraints";
import { exportEdgeList } from "./export-edge-list";
import { createTikzExportTask } from "./export-tikz";
import type { GraphModel } from "../core/graph/model";
import {
  getExportNodeEntries,
  type ExportNodeEntry,
} from "./export-node-labels";
import { serializeGraphModel } from "../core/graph/graph-json";

export type GraphExportFormat =
  "edge-list" | "adjacency-list" | "adjacency-matrix" | "json" | "tikz";

const plainText = {
  extension: "txt",
  mimeType: "text/plain;charset=utf-8",
} as const;

export const GRAPH_EXPORT_FORMATS: Array<{
  value: GraphExportFormat;
  extension: "txt" | "json" | "tex";
  mimeType: string;
}> = [
  { value: "edge-list", ...plainText },
  { value: "adjacency-list", ...plainText },
  { value: "adjacency-matrix", ...plainText },
  { value: "json", extension: "json", mimeType: "application/json" },
  {
    value: "tikz",
    extension: "tex",
    mimeType: "application/x-tex;charset=utf-8",
  },
];

export function exportGraph(
  model: GraphModel,
  format: GraphExportFormat,
): string {
  const task = createGraphExportTask(model, format);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

export function* createGraphExportTask(
  model: GraphModel,
  format: GraphExportFormat,
): Generator<void, string> {
  const problem = graphExportProblem(model, format);
  if (problem) throw new Error(problem);
  const text =
    format === "tikz"
      ? yield* createTikzExportTask(model)
      : exportUnchecked(model, format);
  if (format !== "json" && text.length > GRAPH_MAX_INPUT_CHARS)
    throw new Error("input-limit");
  return text;
}

function exportUnchecked(
  model: GraphModel,
  format: Exclude<GraphExportFormat, "tikz">,
): string {
  switch (format) {
    case "json":
      return serializeGraphModel(model);
    case "adjacency-list":
      return exportAdjacencyList(model);
    case "adjacency-matrix":
      return exportAdjacencyMatrix(model);
    default:
      return exportEdgeList(model);
  }
}

export function hasLossyAdjacencyExport(
  model: GraphModel,
  format: GraphExportFormat,
) {
  if (format !== "adjacency-list" && format !== "adjacency-matrix") {
    return false;
  }

  const seen = new Set<string>();

  for (const edge of model.edges) {
    const key = edgePairKey(edge.source, edge.target, model.settings.directed);

    if (seen.has(key)) {
      return true;
    }

    seen.add(key);
  }

  return false;
}

export function getGraphExportFormat(format: GraphExportFormat) {
  return (
    GRAPH_EXPORT_FORMATS.find((item) => item.value === format) ??
    GRAPH_EXPORT_FORMATS[0]
  );
}

function forEachAdjacency(
  model: GraphModel,
  entries: ExportNodeEntry[],
  visit: (row: number, column: number, weight: string) => void,
) {
  const indices = new Map(entries.map(({ node }, index) => [node.id, index]));
  const { directed, weighted } = model.settings;
  for (const edge of model.edges) {
    const source = indices.get(edge.source);
    const target = indices.get(edge.target);
    if (source == null || target == null) continue;
    const value = weighted ? (edge.weight ?? "1") : "1";
    visit(source, target, value);
    if (!directed && source !== target) visit(target, source, value);
  }
}

function exportAdjacencyList(model: GraphModel): string {
  const entries = getExportNodeEntries(model);
  const rows = entries.map((): { label: number; value: string }[] => []);
  forEachAdjacency(model, entries, (source, target, weight) => {
    const label = entries[target]!.label;
    rows[source]!.push({
      label,
      value: model.settings.weighted ? `${label}(${weight})` : String(label),
    });
  });
  return rows
    .map((row, index) => {
      const targets = row
        .sort((a, b) => a.label - b.label)
        .map(({ value }) => value);
      return `${entries[index]!.label}: ${targets.join(" ")}`;
    })
    .join("\n");
}

function exportAdjacencyMatrix(model: GraphModel): string {
  const entries = getExportNodeEntries(model);
  if (entries.length === 0) return "";
  if (entries.length ** 2 < model.edges.length * 2) {
    const matrix = entries.map(() => Array<string>(entries.length).fill("0"));
    forEachAdjacency(model, entries, (row, column, value) => {
      matrix[row]![column] = value;
    });
    return matrix.map((row) => row.join(" ")).join("\n");
  }

  const rows = entries.map(() => new Map<number, string>());
  forEachAdjacency(model, entries, (row, column, value) => {
    rows[row]!.set(column, value);
  });
  const emptyRow = "0 ".repeat(entries.length - 1) + "0";
  return rows
    .map((row) => {
      if (row.size === 0) return emptyRow;
      let cursor = 0;
      let text = "";

      for (const [column, value] of [...row].sort(([a], [b]) => a - b)) {
        text += "0 ".repeat(column - cursor) + value;
        cursor = column + 1;
        if (cursor < entries.length) text += " ";
      }
      if (cursor < entries.length)
        text += "0 ".repeat(entries.length - cursor - 1) + "0";
      return text;
    })
    .join("\n");
}

export function graphExportProblem(
  model: GraphModel,
  format: GraphExportFormat,
): string | null {
  if (format === "json" || format === "tikz") return null;
  if (hasLossyAdjacencyExport(model, format)) return "parallel-edges";
  if (format === "adjacency-matrix") {
    if (
      model.settings.weighted &&
      model.edges.some((edge) => {
        const weight = Number(edge.weight ?? "1");
        return !Number.isFinite(weight) || weight === 0;
      })
    )
      return "matrix-weight";

    let size = Math.max(0, 2 * model.nodes.length ** 2 - 1);
    if (model.settings.weighted)
      for (const edge of model.edges)
        size +=
          Math.max(0, (edge.weight ?? "1").length - 1) *
          (!model.settings.directed && edge.source !== edge.target ? 2 : 1);
    if (size > GRAPH_MAX_INPUT_CHARS) return "input-limit";
  }
  if (
    model.settings.weighted &&
    model.edges.some((edge) => {
      const weight = edge.weight ?? "1";
      return (
        !weight ||
        /[\s,#]/.test(weight) ||
        weight.includes("//") ||
        (format === "adjacency-list" && /[()]/.test(weight))
      );
    })
  )
    return "weight-token";
  return null;
}

import { runTask } from "../compute/run-in-slices";
import { GRAPH_MAX_INPUT_CHARS } from "../core/graph/graph-limits";
import { createEdgePairFilter } from "../core/graph/edge-constraints";
import { exportEdgeList } from "./export-edge-list";
import { createTikzExportTask } from "./export-tikz";
import type { GraphModel } from "../core/graph/model";
import { getExportNodeEntries } from "./export-node-labels";
import { serializeGraphModel } from "../core/graph/graph-json";
import type { GraphExportFormat } from "./export-formats";

export {
  GRAPH_EXPORT_FORMATS,
  getGraphExportFormat,
  type GraphExportFormat,
} from "./export-formats";

export function exportGraph(
  model: GraphModel,
  format: GraphExportFormat,
): string {
  return runTask(createGraphExportTask(model, format));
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
    case "adjacency-matrix":
      return exportAdjacency(model, format);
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

  const firstPair = createEdgePairFilter(model.settings.directed);
  return model.edges.some(({ source, target }) => !firstPair(source, target));
}

type Neighbour = { column: number; weight: string };

function exportAdjacency(
  model: GraphModel,
  format: "adjacency-list" | "adjacency-matrix",
) {
  const entries = getExportNodeEntries(model);
  const indices = new Map(entries.map(({ node }, index) => [node.id, index]));
  const rows = entries.map((): Neighbour[] => []);
  const { directed, weighted } = model.settings;
  for (const edge of model.edges) {
    const source = indices.get(edge.source);
    const target = indices.get(edge.target);
    if (source === undefined || target === undefined) continue;
    const weight = weighted ? (edge.weight ?? "1") : "1";
    rows[source]!.push({ column: target, weight });
    if (!directed && source !== target)
      rows[target]!.push({ column: source, weight });
  }

  if (format === "adjacency-matrix") {
    const emptyRow = "0 ".repeat(entries.length).slice(0, -1);
    return rows
      .map((row) => matrixRow(row, entries.length, emptyRow))
      .join("\n");
  }
  return rows
    .map((row, index) => {
      const targets = row.sort(byColumn).map(({ column, weight }) => {
        const label = entries[column]!.label;
        return weighted ? `${label}(${weight})` : String(label);
      });
      return `${entries[index]!.label}: ${targets.join(" ")}`;
    })
    .join("\n");
}

function byColumn(a: Neighbour, b: Neighbour) {
  return a.column - b.column;
}

function matrixRow(row: Neighbour[], size: number, emptyRow: string) {
  if (!row.length) return emptyRow;
  // For a dense row, writing columns directly is cheaper than sorting them.
  if (row.length * 2 > size) {
    const values = Array<string>(size).fill("0");
    for (const { column, weight } of row) values[column] = weight;
    return values.join(" ");
  }

  // Each missing column contributes two characters ("0 ") from the empty row.
  let text = "";
  let cursor = 0;
  for (const { column, weight } of row.sort(byColumn)) {
    text += emptyRow.slice(2 * cursor, 2 * column) + weight;
    cursor = column + 1;
    if (cursor < size) text += " ";
  }
  return text + emptyRow.slice(2 * cursor);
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

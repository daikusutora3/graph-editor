import { GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { createEdge, createEmptyGraphModel } from "../core/graph/graph-factory";
import type { ImportSource } from "./import-source";
import { importTextLimitWarning } from "./import-text-limits";
import type { ImportResult } from "./import-types";
import {
  createIndexedNodes,
  importFailure,
  importLimitFailure,
  readImportSettings,
  type ImportOptions,
} from "./import-utils";

const treeNames = {
  "parent-list": "Parent list",
  "weighted-parent-list": "Weighted parent list",
  "tree-edge-list": "Tree edge list",
};

export type TreeFormat = keyof typeof treeNames;

type TreeEdge = { source: number; target: number; weight?: string };

export function readTreeInput(
  source: ImportSource,
  kind: TreeFormat,
):
  | { nodeCount: number; edges: null }
  | { nodeCount: number; edges: TreeEdge[]; indexBase: 0 | 1 }
  | null {
  const nodeCount = Number(source.firstRow[0]);
  if (
    source.firstRow.length !== 1 ||
    !Number.isInteger(nodeCount) ||
    nodeCount < 1
  )
    return null;

  let sources: number[];
  let targets: number[] | undefined;
  if (kind === "parent-list") {
    if (
      nodeCount < 2 ||
      source.lines.length !== 2 ||
      source.rows[1]!.length !== nodeCount - 1
    )
      return null;
    sources = source.rows[1]!.map(Number);
    if (sources.some((value) => !Number.isInteger(value))) return null;
    if (nodeCount > GRAPH_MAX_NODES) return { nodeCount, edges: null };
  } else {
    if (source.lines.length !== nodeCount) return null;
    const rows = source.dataRows;
    if (rows.some((row) => row.length !== 2)) return null;
    if (nodeCount > GRAPH_MAX_NODES) return { nodeCount, edges: null };
    sources = rows.map(([from]) => Number(from));
    if (kind === "tree-edge-list") targets = rows.map(([, to]) => Number(to));
  }

  // Without an explicit zero, labels start at 1, even for a single vertex.
  const indexBase: 0 | 1 = sources.includes(0) || targets?.includes(0) ? 0 : 1;
  const edges: TreeEdge[] = sources.map((from, index) => ({
    source: from - indexBase,
    target: targets ? targets[index]! - indexBase : index + 1,
    weight:
      kind === "weighted-parent-list" ? source.rows[index + 1]![1] : undefined,
  }));
  if (!isTree(edges, nodeCount)) return null;
  return { nodeCount, indexBase, edges };
}

// All formats supply N-1 edges. In a parent list each non-root node also
// has exactly one incoming edge, so the same cycle check proves rootedness.
function isTree(edges: TreeEdge[], nodeCount: number) {
  const parents = Array.from({ length: nodeCount }, (_, index) => index);
  function find(node: number) {
    while (parents[node] !== node) {
      parents[node] = parents[parents[node]!]!;
      node = parents[node]!;
    }
    return node;
  }

  for (const { source, target } of edges) {
    if (
      !Number.isInteger(source) ||
      !Number.isInteger(target) ||
      source < 0 ||
      source >= nodeCount ||
      target < 0 ||
      target >= nodeCount
    )
      return false;
    const left = find(source);
    const right = find(target);
    if (left === right) return false;
    parents[left] = right;
  }
  return true;
}

export function tryImportTree(
  source: ImportSource,
  formatKind: TreeFormat,
  options: ImportOptions,
): ImportResult | null {
  const input = source.readTree(formatKind);
  if (!input) return null;
  const format = treeNames[formatKind];
  const { nodeCount, edges } = input;
  if (!edges)
    return importLimitFailure(
      "nodes",
      nodeCount,
      GRAPH_MAX_NODES,
      options,
      format,
      formatKind,
    );

  const settings = readImportSettings(options);
  settings.indexBase = input.indexBase;
  if (formatKind !== "tree-edge-list") settings.directed = true;
  if (formatKind === "weighted-parent-list") {
    settings.weighted = true;
    settings.weightKind = "number";
    for (const [index, edge] of edges.entries()) {
      const warning = importTextLimitWarning(
        edge.weight!,
        "edge-weight",
        source.lines[index + 1]!.number,
      );
      if (warning) return importFailure(warning, options, format, formatKind);
    }
  }

  const model = createEmptyGraphModel(settings);
  model.nodes = createIndexedNodes(nodeCount, settings.indexBase);
  model.edges = edges.map((edge, index) =>
    createEdge({
      id: `e${index}`,
      source: model.nodes[edge.source]!.id,
      target: model.nodes[edge.target]!.id,
      weight: edge.weight,
    }),
  );
  return { model, warnings: [], format, formatKind };
}

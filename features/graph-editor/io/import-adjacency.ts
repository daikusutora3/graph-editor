import { GRAPH_MAX_EDGES, GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { createEdge, createEmptyGraphModel } from "../core/graph/graph-factory";
import {
  arrangeNodes,
  createIndexedNodes,
  detectIndexBase,
  ensureNodeByLabel,
  importLimitFailure,
  importFailure,
  MAX_IMPORT_ADJACENCY_ENTRIES,
  type ImportOptions,
  readImportSettings,
} from "./import-utils";
import type { NodeId } from "../core/graph/model";
import type { ImportResult, ImportWarning } from "./import-types";
import type { ImportSource } from "./import-source";

export function tryImportAdjacencyMatrix(
  source: ImportSource,
  options: ImportOptions,
): ImportResult | null {
  const { lines } = source;
  if (lines.length < 1 || source.firstRow.length !== lines.length) {
    return null;
  }
  if (lines.length > GRAPH_MAX_NODES) {
    if (source.rows.some((row) => row.length !== lines.length)) return null;
    return importLimitFailure(
      "nodes",
      lines.length,
      GRAPH_MAX_NODES,
      options,
      "Adjacency matrix",
      "adjacency-matrix",
    );
  }

  const matrix = source.matrix;
  if (!matrix) return null;
  const { size, isSymmetric, hasWeightedValue } = matrix;

  const directed = options.directed || !isSymmetric;

  const edgeCount = directed
    ? matrix.directedEdgeCount
    : matrix.undirectedEdgeCount;

  if (edgeCount > GRAPH_MAX_EDGES) {
    return importLimitFailure(
      "edges",
      edgeCount,
      GRAPH_MAX_EDGES,
      options,
      "Adjacency matrix",
      "adjacency-matrix",
    );
  }

  const settings = readImportSettings({
    ...options,
    directed,
    weighted: Boolean(hasWeightedValue || options.weighted),
  });
  const model = createEmptyGraphModel(settings);

  model.nodes = createIndexedNodes(size, settings.indexBase);

  for (const { source: from, target, value } of matrix.entries) {
    if (!directed && target < from) continue;
    const sourceNode = model.nodes[from];
    const targetNode = model.nodes[target];
    if (!sourceNode || !targetNode) continue;
    model.edges.push(
      createEdge({
        id: `e${model.edges.length}`,
        source: sourceNode.id,
        target: targetNode.id,
        weight: settings.weighted ? String(value) : undefined,
      }),
    );
  }

  return {
    model,
    warnings: [],
    format: "Adjacency matrix",
    formatKind: "adjacency-matrix",
  };
}

export function tryImportAdjacencyList(
  importSource: ImportSource,
  options: ImportOptions,
): ImportResult | null {
  const { warning, list } = importSource.adjacencyList;
  if (warning)
    return importFailure(warning, options, "Adjacency list", "adjacency-list");
  if (!list) return null;
  const { labels, separator, entryCount, hasWeightedTargets, rows } = list;
  const nodeCount = labels.size;

  if (nodeCount > GRAPH_MAX_NODES) {
    return importLimitFailure(
      "nodes",
      nodeCount,
      GRAPH_MAX_NODES,
      options,
      "Adjacency list",
      "adjacency-list",
    );
  }
  if (entryCount > MAX_IMPORT_ADJACENCY_ENTRIES) {
    return importLimitFailure(
      "adjacency-entries",
      entryCount,
      MAX_IMPORT_ADJACENCY_ENTRIES,
      options,
      "Adjacency list",
      "adjacency-list",
    );
  }

  const settings = readImportSettings({
    ...options,
    indexBase: detectIndexBase(labels, options.indexBase),
    directed: options.directed || separator === "->",
    weighted: Boolean(hasWeightedTargets || options.weighted),
  });
  const model = createEmptyGraphModel(settings);
  const idByLabel = new Map<string, NodeId>();
  const seenUndirected = new Set<string>();
  const warnings: ImportWarning[] = [];

  rows.forEach(({ number, row }) => {
    const { sourceLabel } = row;

    if (!sourceLabel) {
      warnings.push({ code: "missing-source", line: number });
      return;
    }

    const source = ensureNodeByLabel(model, idByLabel, sourceLabel);
    row.targets.forEach(({ label: targetLabel, weight }) => {
      if (!targetLabel) {
        warnings.push({ code: "missing-target", line: number });
        return;
      }
      const target = ensureNodeByLabel(model, idByLabel, targetLabel);

      if (!settings.directed) {
        const key = [source, target].sort().join("\0");
        if (seenUndirected.has(key)) {
          return;
        }
        seenUndirected.add(key);
      }

      model.edges.push(
        createEdge({
          id: `e${model.edges.length}`,
          source,
          target,
          weight: settings.weighted ? (weight ?? "1") : undefined,
        }),
      );
    });
  });

  if (model.edges.length > GRAPH_MAX_EDGES) {
    return importLimitFailure(
      "edges",
      model.edges.length,
      GRAPH_MAX_EDGES,
      options,
      "Adjacency list",
      "adjacency-list",
    );
  }
  arrangeNodes(model);

  return {
    model,
    warnings,
    format: "Adjacency list",
    formatKind: "adjacency-list",
  };
}

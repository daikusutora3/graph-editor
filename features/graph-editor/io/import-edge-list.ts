import { GRAPH_MAX_EDGES, GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { createEdge, createEmptyGraphModel } from "../core/graph/graph-factory";
import {
  createIndexedNodes,
  importLimitFailure,
  importFailure,
  readImportSettings,
  type ImportOptions,
} from "./import-utils";
import type { ImportResult, ImportWarning } from "./import-types";
import { importTextLimitWarning } from "./import-text-limits";
import { readStructuredEdgeList, type ImportSource } from "./import-source";

export function importStructuredEdgeList(
  source: ImportSource,
  options: ImportOptions = {},
): ImportResult {
  const warnings: ImportWarning[] = [];
  const settings = readImportSettings(options);
  const { lines } = source;
  // A structured header requires whitespace, even when edge rows use commas.
  const list = lines[0]?.text.includes(",")
    ? readStructuredEdgeList(
        lines[0].text.split(/\s+/),
        source.dataRows,
        lines[0],
      )
    : source.structuredEdgeList;
  if (list.warning)
    return { model: createEmptyGraphModel(settings), warnings: [list.warning] };
  const { nodeCount, edgeCount } = list;
  if (nodeCount > GRAPH_MAX_NODES) {
    return importLimitFailure(
      "nodes",
      nodeCount,
      GRAPH_MAX_NODES,
      options,
      "Contest edge list",
      "contest-edge-list",
    );
  }
  if (edgeCount > GRAPH_MAX_EDGES) {
    return importLimitFailure(
      "edges",
      edgeCount,
      GRAPH_MAX_EDGES,
      options,
      "Contest edge list",
      "contest-edge-list",
    );
  }

  const dataRows = source.dataRows;

  if (settings.weighted) {
    for (const [index, parts] of dataRows.entries()) {
      if (parts[2] === undefined) continue;
      const warning = importTextLimitWarning(
        parts[2],
        "edge-weight",
        lines[index + 1]!.number,
      );
      if (warning)
        return importFailure(
          warning,
          options,
          "Contest edge list",
          "contest-edge-list",
        );
    }
  }
  const inputIndexBase = inferStructuredEdgeListIndexBase(
    list.edgeRows,
    nodeCount,
    settings.indexBase,
  );
  const model = createEmptyGraphModel({
    ...settings,
    indexBase: inputIndexBase,
  });
  model.nodes = createIndexedNodes(nodeCount, inputIndexBase);

  if (dataRows.length < edgeCount) {
    warnings.push({
      code: "missing-edges",
      expected: edgeCount,
      found: dataRows.length,
    });
  }
  if (dataRows.length > edgeCount) {
    warnings.push({
      code: "extra-edge-lines",
      count: dataRows.length - edgeCount,
    });
  }

  const expectedColumns = settings.weighted ? 3 : 2;
  for (const [index, parts] of list.edgeRows.entries()) {
    const line = lines[index + 1]!;
    if (parts.length !== expectedColumns) {
      warnings.push({
        code: "expected-integers",
        line: line.number,
        expected: expectedColumns,
        shape: settings.weighted ? "u v w" : "u v",
        got: parts.length,
      });
      continue;
    }

    const sourceIndex = Number(parts[0]) - inputIndexBase;
    const targetIndex = Number(parts[1]) - inputIndexBase;
    if (
      !Number.isInteger(sourceIndex) ||
      !Number.isInteger(targetIndex) ||
      sourceIndex < 0 ||
      sourceIndex >= nodeCount ||
      targetIndex < 0 ||
      targetIndex >= nodeCount
    ) {
      warnings.push({
        code: "node-out-of-range",
        line: line.number,
        source: parts[0] ?? "",
        target: parts[1] ?? "",
        min: inputIndexBase,
        max: nodeCount - 1 + inputIndexBase,
      });
      continue;
    }

    model.edges.push(
      createEdge({
        id: `e${index}`,
        source: model.nodes[sourceIndex]!.id,
        target: model.nodes[targetIndex]!.id,
        weight: settings.weighted ? parts[2] : undefined,
      }),
    );
  }

  return {
    model,
    warnings,
    format: "Contest edge list",
    formatKind: "contest-edge-list",
  };
}

function inferStructuredEdgeListIndexBase(
  edgeRows: string[][],
  nodeCount: number,
  fallback: 0 | 1,
) {
  // Endpoints between 1 and N-1 fit both bases. Zero wins if bad rows contain both boundaries.
  let base = fallback;
  for (const [left, right] of edgeRows) {
    const from = Number(left);
    const to = Number(right);
    if (from === 0 || to === 0) return 0;
    if (from === nodeCount || to === nodeCount) base = 1;
  }
  return base;
}

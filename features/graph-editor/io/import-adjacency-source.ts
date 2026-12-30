import { createEdgePairFilter } from "../core/graph/edge-constraints";
import { GRAPH_MAX_NODES } from "../core/graph/graph-limits";
import { importTextLimitWarning } from "./import-text-limits";
import type { ImportWarning } from "./import-types";
import {
  MAX_IMPORT_ADJACENCY_ENTRIES,
  type ParsedLine,
  splitTokens,
} from "./import-utils";

type AdjacencyRow = {
  count: number;
  sourceLabel: string;
  targets: { label: string; weight?: string }[];
};

function readTarget(token: string) {
  if (!token.endsWith(")")) return { label: token };
  const match = /^(.+)\(([^()]*)\)$/.exec(token);
  return match
    ? { label: match[1]!.trim(), weight: match[2]!.trim() || "1" }
    : { label: token };
}

function readRow(text: string) {
  const index = text.search(/->|:/);
  if (index < 0) return null;
  const separator = text[index] === ":" ? ":" : "->";
  const rest = text.slice(index + separator.length);
  const tokens = splitTokens(rest);
  if (
    /->|:/.test(rest) &&
    tokens.some((token) => /->|:/.test(readTarget(token).label))
  )
    return null;
  return { separator, sourceLabel: text.slice(0, index).trim(), tokens };
}

/** Detection and import share syntax and counts, independent of graph settings. */
export function readAdjacencyList(lines: ParsedLine[]) {
  const cache = new Map<string, AdjacencyRow>();
  const labels = new Set<string>();
  const rows: { number: number; row: AdjacencyRow }[] = [];
  let separator: string | undefined;
  let entryCount = 0;
  let maxTargets = 0;
  let hasWeightedTargets = false;
  let hasMissingLabel = false;
  let warning: ImportWarning | undefined;
  let previousText: string | undefined;
  let previousRow: AdjacencyRow | undefined;
  for (const { text, number } of lines) {
    let row = text === previousText ? previousRow : cache.get(text);
    if (row) {
      // Repeated bare sources have no further effect. Missing sources still
      // need a warning at each physical line.
      if (!row.count && row.sourceLabel) continue;
    } else {
      const parsed = readRow(text);
      // A text error on an earlier line takes precedence in explicit mode.
      if (
        !parsed ||
        (separator !== undefined && separator !== parsed.separator)
      )
        return { warning, list: null };
      separator = parsed.separator;
      const { sourceLabel, tokens } = parsed;
      row = { sourceLabel, count: tokens.length, targets: [] };
      maxTargets = Math.max(maxTargets, row.count);
      if (cache.size < GRAPH_MAX_NODES) cache.set(text, row);
      warning ??= importTextLimitWarning(sourceLabel, "node-label", number);
      hasMissingLabel ||= !sourceLabel;
      labels.add(sourceLabel);
      // Even when the input is too large we need exact counts and the first
      // text warning, but no more edge objects.
      const keepTargets =
        entryCount + row.count <= MAX_IMPORT_ADJACENCY_ENTRIES;
      for (const token of tokens) {
        const target = readTarget(token);
        const { label, weight } = target;
        warning ??= importTextLimitWarning(label, "node-label", number);
        hasMissingLabel ||= !label;
        labels.add(label);
        if (weight !== undefined) {
          hasWeightedTargets = true;
          warning ??= importTextLimitWarning(weight, "edge-weight", number);
        }
        if (keepTargets) row.targets.push(target);
      }
    }
    previousText = text;
    previousRow = row;
    entryCount += row.count;
    if (
      entryCount <= MAX_IMPORT_ADJACENCY_ENTRIES &&
      (row.count || labels.size <= GRAPH_MAX_NODES)
    )
      rows.push({ number, row });
  }
  if (separator === undefined) return { warning, list: null };
  return {
    warning,
    list: {
      rows,
      labels,
      separator,
      hasWeightedTargets,
      hasMissingLabel,
      entryCount,
      maxTargets,
      edgeCount(directed: boolean) {
        if (entryCount > MAX_IMPORT_ADJACENCY_ENTRIES) return undefined;
        if (directed || separator === "->") return entryCount;
        const firstPair = createEdgePairFilter(false);
        let count = 0;
        for (const { row } of rows)
          for (const target of row.targets)
            if (firstPair(row.sourceLabel, target.label)) count++;
        return count;
      },
    },
  };
}

import { GRAPH_COLORS, normalizeGraphColor } from "../core/graph/colors";
import type { GraphModel } from "../core/graph/model";
import {
  fail,
  hasOnly,
  isNodeSelector,
  isRecord,
  nodeSelectorSchema,
  resolveUniqueNode,
} from "./tool-primitives";
type Decimal = { sign: -1 | 0 | 1; digits: string; order: number };

// Compare decimal notation without rounding its significand to an IEEE double.
// The input and exponent limits also avoid allocating strings proportional to
// untrusted exponents (including imported edge weights).
function parseDecimal(value: unknown): Decimal | undefined {
  if (
    typeof value !== "string" &&
    (typeof value !== "number" || !Number.isFinite(value))
  )
    return;
  if (typeof value === "string" && value.length > 256) return;
  const text = String(value).trim();
  if (text.length > 256) return;
  const match =
    /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match) return;
  const exponentText = (match[5] ?? "0").replace(/^[+-]?0*/, "");
  if (exponentText.length > 5) return;
  const exponent = Number(match[5] ?? "0");
  if (!Number.isFinite(exponent) || Math.abs(exponent) > 10_000) return;
  const fraction = match[3] ?? match[4] ?? "";
  const digits = `${match[2] ?? ""}${fraction}`.replace(/^0+/, "");
  if (!digits) return { sign: 0, digits: "0", order: 0 };
  return {
    sign: match[1] === "-" ? -1 : 1,
    digits,
    order: digits.length + exponent - fraction.length,
  };
}

function compareDecimal(a: Decimal, b: Decimal): number {
  if (a.sign !== b.sign) return a.sign < b.sign ? -1 : 1;
  if (a.sign === 0) return 0;
  if (a.order !== b.order) return (a.order < b.order ? -1 : 1) * a.sign;
  const length = Math.max(a.digits.length, b.digits.length);
  for (let i = 0; i < length; i++) {
    const left = a.digits.charCodeAt(i) || 48;
    const right = b.digits.charCodeAt(i) || 48;
    if (left !== right) return (left < right ? -1 : 1) * a.sign;
  }
  return 0;
}

export const nodeFilterSchema = {
  type: "object",
  description:
    "All conditions must match. The reference node is excluded from its own neighbors.",
  properties: {
    color: {
      type: "string",
      enum: GRAPH_COLORS,
      description: "Match this color; paper means the default.",
    },
    neighborOf: {
      type: "object",
      description:
        "Match neighbors of this node. For directed edges, choose out, in, or all; undirected edges match in either direction.",
      properties: {
        node: nodeSelectorSchema,
        direction: { type: "string", enum: ["all", "in", "out"] },
      },
      required: ["node"],
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

export const edgeFilterSchema = {
  type: "object",
  description:
    "All conditions must match. Weights over 256 characters, non-decimal weights, and exponents beyond +/-10000 are excluded and counted.",
  properties: {
    color: {
      type: "string",
      enum: GRAPH_COLORS,
      description: "Match this color; paper means the default.",
    },
    minWeight: {
      type: ["number", "string"],
      description:
        "Inclusive minimum; use a string for exact digits. Decimal values have up to 256 characters and exponent +/-10000. Missing weights count as 1.",
    },
    maxWeight: {
      type: ["number", "string"],
      description:
        "Inclusive maximum; use a string for exact digits. Decimal values have up to 256 characters and exponent +/-10000. Missing weights count as 1.",
    },
  },
  additionalProperties: false,
};

// A batch can target explicit IDs or the current selection without a filter.
// When a filter is present, an empty match must still reject the edit.
export function resolveBatchFilters(
  graph: GraphModel,
  { nodeFilter, edgeFilter }: Record<string, unknown>,
) {
  if (nodeFilter === undefined && edgeFilter === undefined) return;
  return resolveFilterTargets(graph, nodeFilter, edgeFilter);
}

export function resolveFilterTargets(
  graph: GraphModel,
  nf: unknown,
  ef: unknown,
  allowEmpty = false,
) {
  const minWeight =
    isRecord(ef) && ef.minWeight !== undefined
      ? parseDecimal(ef.minWeight)
      : undefined;
  const maxWeight =
    isRecord(ef) && ef.maxWeight !== undefined
      ? parseDecimal(ef.maxWeight)
      : undefined;
  if (
    nf !== undefined &&
    (!isRecord(nf) ||
      !hasOnly(nf, ["color", "neighborOf"]) ||
      Object.keys(nf).length === 0 ||
      (nf.color !== undefined && normalizeGraphColor(nf.color) === undefined) ||
      (nf.neighborOf !== undefined &&
        (!isRecord(nf.neighborOf) ||
          !hasOnly(nf.neighborOf, ["node", "direction"]) ||
          !isNodeSelector(nf.neighborOf.node) ||
          (nf.neighborOf.direction !== undefined &&
            !["all", "in", "out"].includes(
              nf.neighborOf.direction as string,
            )))))
  )
    return fail(
      "invalid-input",
      "Invalid node filter. Color names are lowercase.",
    );
  if (
    ef !== undefined &&
    (!isRecord(ef) ||
      !hasOnly(ef, ["color", "minWeight", "maxWeight"]) ||
      Object.keys(ef).length === 0 ||
      (ef.color !== undefined && normalizeGraphColor(ef.color) === undefined) ||
      (ef.minWeight !== undefined && !minWeight) ||
      (ef.maxWeight !== undefined && !maxWeight) ||
      (minWeight && maxWeight && compareDecimal(minWeight, maxWeight) > 0))
  )
    return fail(
      "invalid-input",
      "Invalid edge filter. Weight bounds must be valid inclusive decimal numbers.",
    );
  // Reject own properties whose value is undefined: they are not conditions.
  if (
    (isRecord(nf) && nf.color === undefined && nf.neighborOf === undefined) ||
    (isRecord(ef) &&
      ef.color === undefined &&
      ef.minWeight === undefined &&
      ef.maxWeight === undefined)
  )
    return fail(
      "invalid-input",
      "A filter must contain at least one condition.",
    );
  const nodeFilter = isRecord(nf) ? nf : undefined;
  const edgeFilter = isRecord(ef) ? ef : undefined;
  const hasWeightFilter =
    edgeFilter !== undefined &&
    (edgeFilter.minWeight !== undefined || edgeFilter.maxWeight !== undefined);
  if (hasWeightFilter && !graph.settings.weighted)
    return fail(
      "unweighted-graph",
      "Weight conditions require a weighted graph.",
    );

  let neighbors: Set<string> | undefined;
  if (nodeFilter && isRecord(nodeFilter.neighborOf)) {
    const selector = nodeFilter.neighborOf.node;
    if (!isNodeSelector(selector))
      return fail("invalid-input", "Invalid neighbor selector.");
    const reference = resolveUniqueNode(graph.nodes, selector, {
      missing: "The neighbor reference did not match a node.",
      ambiguous:
        "The neighbor reference matches multiple nodes. Use a node ID.",
    });
    if ("error" in reference) return reference.error;
    const id = reference.value.id;
    const direction = nodeFilter.neighborOf.direction ?? "all";
    neighbors = new Set<string>();
    for (const edge of graph.edges) {
      if (
        (!graph.settings.directed || direction !== "in") &&
        edge.source === id
      )
        neighbors.add(edge.target);
      if (
        (!graph.settings.directed || direction !== "out") &&
        edge.target === id
      )
        neighbors.add(edge.source);
    }
    neighbors.delete(id);
  }
  const nodeIds = new Set<string>();
  if (nodeFilter) {
    for (const node of graph.nodes) {
      if (
        nodeFilter.color !== undefined &&
        (node.color ?? "paper") !== nodeFilter.color
      )
        continue;
      if (neighbors && !neighbors.has(node.id)) continue;
      nodeIds.add(node.id);
    }
  }
  const edgeIds = new Set<string>();
  let nonNumericWeights = 0;
  if (edgeFilter) {
    for (const edge of graph.edges) {
      if (
        edgeFilter.color !== undefined &&
        (edge.color ?? "paper") !== edgeFilter.color
      )
        continue;
      if (hasWeightFilter) {
        const value = parseDecimal(edge.weight ?? "1");
        if (!value) {
          nonNumericWeights++;
          continue;
        }
        if (minWeight && compareDecimal(value, minWeight) < 0) continue;
        if (maxWeight && compareDecimal(value, maxWeight) > 0) continue;
      }
      edgeIds.add(edge.id);
    }
  }
  if (
    !allowEmpty &&
    ((nodeFilter && !nodeIds.size) || (edgeFilter && !edgeIds.size))
  )
    return {
      ...fail(
        "no-targets",
        "At least one requested filter matched no elements; nothing changed.",
      ),
      nodeCount: nodeIds.size,
      edgeCount: edgeIds.size,
      nonNumericWeights,
    };
  return { ok: true as const, nodeIds, edgeIds, nonNumericWeights };
}

import { GRAPH_COLORS, normalizeGraphColor } from "../core/graph/colors";
import type { GraphModel } from "../core/graph/model";
import {
  fail,
  hasOnly,
  isNodeSelector,
  isRecord,
  type NodeSelector,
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

const neighborDirections = ["all", "in", "out"];
const filterColorSchema = {
  type: "string",
  enum: GRAPH_COLORS,
  description: "Match this color; paper means the default.",
};

export const nodeFilterSchema = {
  type: "object",
  description:
    "All conditions must match. The reference node is excluded from its own neighbors.",
  properties: {
    color: filterColorSchema,
    neighborOf: {
      type: "object",
      description:
        "Match neighbors of this node. For directed edges, choose out, in, or all; undirected edges match in either direction.",
      properties: {
        node: nodeSelectorSchema,
        direction: { type: "string", enum: [...neighborDirections] },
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
    color: filterColorSchema,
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

const nodeFilterKeys = Object.keys(nodeFilterSchema.properties);
const edgeFilterKeys = Object.keys(edgeFilterSchema.properties);
const neighborKeys = Object.keys(
  nodeFilterSchema.properties.neighborOf.properties,
);

function hasFilterFields(
  value: unknown,
  keys: readonly string[],
): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    Object.keys(value).length > 0 &&
    hasOnly(value, keys) &&
    (value.color === undefined ||
      normalizeGraphColor(value.color) !== undefined)
  );
}

function isNeighborFilter(
  value: unknown,
): value is { node: NodeSelector; direction?: string } {
  return (
    isRecord(value) &&
    hasOnly(value, neighborKeys) &&
    isNodeSelector(value.node) &&
    (value.direction === undefined ||
      (typeof value.direction === "string" &&
        neighborDirections.includes(value.direction)))
  );
}

type ElementFilters = { nodeFilter?: unknown; edgeFilter?: unknown };

// A batch can target explicit IDs or the current selection without a filter.
// When a filter is present, an empty match must still reject the edit.
export function resolveBatchFilters(
  graph: GraphModel,
  filters: ElementFilters,
) {
  if (filters.nodeFilter === undefined && filters.edgeFilter === undefined)
    return;
  return resolveFilterTargets(graph, filters);
}

export function resolveFilterTargets(
  graph: GraphModel,
  { nodeFilter, edgeFilter }: ElementFilters,
  allowEmpty = false,
) {
  const invalidNode = "Invalid node filter. Color names are lowercase.";
  const invalidEdge =
    "Invalid edge filter. Weight bounds must be valid inclusive decimal numbers.";
  if (nodeFilter !== undefined && !hasFilterFields(nodeFilter, nodeFilterKeys))
    return fail("invalid-input", invalidNode);

  const neighbor = nodeFilter?.neighborOf;
  if (neighbor !== undefined && !isNeighborFilter(neighbor))
    return fail("invalid-input", invalidNode);

  if (edgeFilter !== undefined && !hasFilterFields(edgeFilter, edgeFilterKeys))
    return fail("invalid-input", invalidEdge);
  const minWeight = parseDecimal(edgeFilter?.minWeight);
  const maxWeight = parseDecimal(edgeFilter?.maxWeight);
  if (
    (edgeFilter?.minWeight !== undefined && !minWeight) ||
    (edgeFilter?.maxWeight !== undefined && !maxWeight) ||
    (minWeight && maxWeight && compareDecimal(minWeight, maxWeight) > 0)
  )
    return fail("invalid-input", invalidEdge);

  // Reject own properties whose value is undefined: they are not conditions.
  if (
    (nodeFilter && nodeFilter.color === undefined && neighbor === undefined) ||
    (edgeFilter && edgeFilter.color === undefined && !minWeight && !maxWeight)
  )
    return fail(
      "invalid-input",
      "A filter must contain at least one condition.",
    );
  const hasWeightFilter = minWeight !== undefined || maxWeight !== undefined;
  if (hasWeightFilter && !graph.settings.weighted)
    return fail(
      "unweighted-graph",
      "Weight conditions require a weighted graph.",
    );

  let neighbors: Set<string> | undefined;
  if (neighbor) {
    const reference = resolveUniqueNode(graph.nodes, neighbor.node, {
      missing: "The neighbor reference did not match a node.",
      ambiguous:
        "The neighbor reference matches multiple nodes. Use a node ID.",
    });
    if ("error" in reference) return reference.error;
    const id = reference.value.id;
    const direction = neighbor.direction ?? "all";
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

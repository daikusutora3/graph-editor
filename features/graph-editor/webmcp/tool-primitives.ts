import { edgePairKey } from "../core/graph/edge-constraints";
import type { GraphEdge, GraphModel, GraphNode } from "../core/graph/model";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function hasOnly(
  value: Record<string, unknown>,
  keys: readonly string[],
) {
  return Object.keys(value).every((key) => keys.includes(key));
}

/** Keep the accepted keys in sync with the published schema. Tools check values. */
export function defineToolInput<Fields extends Record<string, object>>(
  properties: Fields,
  required: (keyof Fields & string)[] = [],
) {
  const keys = Object.keys(properties);
  return {
    inputSchema: {
      type: "object",
      properties,
      ...(required.length ? { required: [...required] } : {}),
      additionalProperties: false,
    },
    hasValidKeys(
      input: unknown,
    ): input is Partial<Record<keyof Fields, unknown>> {
      return (
        isRecord(input) &&
        hasOnly(input, keys) &&
        required.every((key) => Object.hasOwn(input, key))
      );
    },
  };
}

export function fail(code: string, message: string) {
  return { ok: false as const, code, message };
}

export const expectedRevisionSchema = {
  type: "string",
  description: "Current graph revision from a read tool.",
};

export function staleRevision(action: string) {
  return fail(
    "stale-revision",
    `The graph changed. Read it again before ${action}.`,
  );
}

export type NodeSelector =
  { id: string; label?: undefined } | { id?: undefined; label: string };

export const nodeSelectorSchema = {
  type: "object",
  description:
    "Identify one node by ID or exact unique label; provide exactly one.",
  properties: { id: { type: "string" }, label: { type: "string" } },
  additionalProperties: false,
};

export function isNodeSelector(value: unknown): value is NodeSelector {
  return (
    isRecord(value) &&
    hasOnly(value, ["id", "label"]) &&
    ((typeof value.id === "string" &&
      value.id.length > 0 &&
      value.label === undefined) ||
      (typeof value.label === "string" && value.id === undefined))
  );
}

export type ToolFailure = ReturnType<typeof fail>;
export type Resolution<T> = { value: T } | { error: ToolFailure };

export function matchingNodes(nodes: GraphNode[], selector: NodeSelector) {
  return nodes.filter((node) =>
    selector.id !== undefined
      ? node.id === selector.id
      : node.label === selector.label,
  );
}

export function resolveUniqueNode(
  nodes: GraphNode[],
  selector: NodeSelector,
  {
    ambiguous,
    missing = "No node matches the selector. Read the graph and try again.",
  }: { ambiguous: string; missing?: string },
): Resolution<GraphNode> {
  const matches = matchingNodes(nodes, selector);
  if (!matches.length) return { error: fail("node-not-found", missing) };
  if (matches.length > 1) return { error: fail("ambiguous-node", ambiguous) };
  return { value: matches[0] };
}

// Bulk selectors need a single index. Null marks labels shared by several nodes.
export function createNodeResolver(nodes: GraphNode[]) {
  const byId = new Map<string, GraphNode>();
  const byLabel = new Map<string, GraphNode | null>();
  for (const node of nodes) {
    byId.set(node.id, node);
    byLabel.set(node.label, byLabel.has(node.label) ? null : node);
  }
  return (selector: NodeSelector): Resolution<GraphNode> => {
    const found =
      selector.id !== undefined
        ? byId.get(selector.id)
        : byLabel.get(selector.label);
    if (found === null)
      return {
        error: fail(
          "ambiguous-node",
          "A node label matches multiple nodes. Use a node ID.",
        ),
      };
    if (!found)
      return {
        error: fail(
          "node-not-found",
          "A node selector did not match. Read the graph and retry.",
        ),
      };
    return { value: found };
  };
}

type EdgeSelector =
  | { id: string }
  | { id?: undefined; source: NodeSelector; target: NodeSelector };

export function createResolver(graph: GraphModel) {
  let resolveNode: ReturnType<typeof createNodeResolver> | undefined;
  const node = (selector: NodeSelector) => {
    resolveNode ??= createNodeResolver(graph.nodes);
    return resolveNode(selector);
  };
  let byId: Map<string, GraphEdge> | undefined;
  let pairs: Map<string, GraphEdge | null> | undefined;
  const key = (source: string, target: string) =>
    edgePairKey(source, target, graph.settings.directed);
  const edge = (selector: EdgeSelector): Resolution<GraphEdge> => {
    if (typeof selector.id === "string") {
      byId ??= new Map(
        graph.edges.map((candidate) => [candidate.id, candidate]),
      );
      const found = byId.get(selector.id);
      return found
        ? { value: found }
        : {
            error: fail(
              "edge-not-found",
              "An edge ID did not match. Read the graph and retry.",
            ),
          };
    }
    const source = node(selector.source);
    if ("error" in source) return source;
    const target = node(selector.target);
    if ("error" in target) return target;
    // Most bulk operations resolve only IDs; avoid copying huge endpoint IDs
    // into pair keys unless an endpoint selector actually needs them.
    if (!pairs) {
      pairs = new Map();
      for (const candidate of graph.edges) {
        const pair = key(candidate.source, candidate.target);
        pairs.set(pair, pairs.has(pair) ? null : candidate);
      }
    }
    const found = pairs.get(key(source.value.id, target.value.id));
    if (found === undefined)
      return {
        error: fail("edge-not-found", "No edge matches the endpoints."),
      };
    if (found === null)
      return {
        error: fail(
          "ambiguous-edge",
          "Multiple edges match the endpoints. Use an edge ID.",
        ),
      };
    return { value: found };
  };
  function edgeIds(selectors: readonly unknown[]): Resolution<Set<string>> {
    const ids = new Set<string>();
    for (const selector of selectors) {
      if (!isEdgeSelector(selector))
        return {
          error: fail(
            "invalid-input",
            "Identify each edge by ID or unique endpoints.",
          ),
        };
      const resolved = edge(selector);
      if ("error" in resolved) return resolved;
      if (ids.has(resolved.value.id))
        return {
          error: fail(
            "duplicate-target",
            "The same edge was specified more than once.",
          ),
        };
      ids.add(resolved.value.id);
    }
    return { value: ids };
  }
  return { node, edge, edgeIds };
}

export function isEdgeSelector(value: unknown): value is EdgeSelector {
  return (
    isRecord(value) &&
    hasOnly(value, ["id", "source", "target"]) &&
    ((typeof value.id === "string" &&
      value.id.length > 0 &&
      value.source === undefined &&
      value.target === undefined) ||
      (value.id === undefined &&
        isNodeSelector(value.source) &&
        isNodeSelector(value.target)))
  );
}

export const edgeSelectorSchema = {
  type: "object",
  description:
    "Edge ID or source and target node selectors. Parallel edges require an ID.",
  properties: {
    id: { type: "string" },
    source: nodeSelectorSchema,
    target: nodeSelectorSchema,
  },
  additionalProperties: false,
};

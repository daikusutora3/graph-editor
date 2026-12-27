import { createToolPage, hasValidPage, pageFields } from "./tool-pages";
import type { GraphEdge, GraphNode } from "../core/graph/model";
import { graphAtom } from "../shell/state/graph-atoms";
import {
  staleRevision,
  matchingNodes,
  createNodeResolver,
  edgeSelectorSchema,
  fail,
  isEdgeSelector,
  isNodeSelector,
  nodeSelectorSchema,
} from "./tool-primitives";
import type { WebMcpTool, WebMcpToolContext } from "./webmcp-types";
import {
  nodeFilterSchema,
  edgeFilterSchema,
  resolveFilterTargets,
} from "./element-filters";

export function createFindElementsTool({
  store,
  revision,
}: WebMcpToolContext): WebMcpTool {
  return {
    name: "find_graph_elements",
    description:
      "Find nodes or edges by selector or filter, without changing the graph or selection. Returns the total match count and bounded pages. Use expectedRevision across pages.",
    inputSchema: {
      type: "object",
      properties: {
        node: {
          ...nodeSelectorSchema,
          description:
            "Find nodes with this ID or exact label. Duplicate labels return multiple candidates.",
        },
        edge: {
          ...edgeSelectorSchema,
          description:
            "Find an edge ID or edges between two uniquely identified nodes. Parallel edges return multiple candidates.",
        },
        nodeFilter: nodeFilterSchema,
        edgeFilter: edgeFilterSchema,
        ...pageFields({
          offset: "Zero-based offset within matching elements, default 0.",
          limit: "Maximum candidates to return, default 10.",
          expectedRevision:
            "Revision from an earlier read; prevents mixing results after edits.",
        }),
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async (input) => {
      if (
        !hasValidPage(input, ["node", "edge", "nodeFilter", "edgeFilter"]) ||
        [input.node, input.edge, input.nodeFilter, input.edgeFilter].filter(
          (value) => value !== undefined,
        ).length !== 1 ||
        (input.node !== undefined && !isNodeSelector(input.node)) ||
        (input.edge !== undefined && !isEdgeSelector(input.edge))
      ) {
        return fail(
          "invalid-input",
          "Provide exactly one node, edge, nodeFilter or edgeFilter, an optional offset and a limit from 1 to 10.",
        );
      }
      const currentRevision = revision();
      if (
        input.expectedRevision !== undefined &&
        input.expectedRevision !== currentRevision
      ) {
        return staleRevision("continuing");
      }
      const graph = store.get(graphAtom);
      let matches: GraphNode[] | GraphEdge[];
      let kind: "nodes" | "edges";
      let nonNumericWeights: number | undefined;
      if (input.node !== undefined) {
        kind = "nodes";
        matches = matchingNodes(graph.nodes, input.node);
      } else if (input.edge !== undefined) {
        kind = "edges";
        if (typeof input.edge.id === "string") {
          const id = input.edge.id;
          matches = graph.edges.filter((edge) => edge.id === id);
        } else {
          const resolveNode = createNodeResolver(graph.nodes);
          const source = resolveNode(input.edge.source);
          if ("error" in source) return source.error;
          const target = resolveNode(input.edge.target);
          if ("error" in target) return target.error;
          matches = graph.edges.filter(
            (edge) =>
              (edge.source === source.value.id &&
                edge.target === target.value.id) ||
              (!graph.settings.directed &&
                edge.source === target.value.id &&
                edge.target === source.value.id),
          );
        }
      } else {
        const filtered = resolveFilterTargets(
          graph,
          input.nodeFilter,
          input.edgeFilter,
          true,
        );
        if (!filtered.ok) return filtered;
        nonNumericWeights = filtered.nonNumericWeights;
        kind = input.nodeFilter !== undefined ? "nodes" : "edges";
        matches =
          kind === "nodes"
            ? graph.nodes.filter((node) => filtered.nodeIds.has(node.id))
            : graph.edges.filter((edge) => filtered.edgeIds.has(edge.id));
      }
      return createToolPage(input, matches, {
        metadata: {
          ok: true,
          revision: currentRevision,
          kind,
          matchCount: matches.length,
          ...(input.edgeFilter !== undefined ? { nonNumericWeights } : {}),
        },
        tooLarge: () =>
          fail(
            "element-too-large",
            "A matching element exceeds the response limit. Its data was not returned.",
          ),
      });
    },
  };
}

import { nanoid } from "nanoid";

import { filterAddableEdges } from "../core/graph/edge-constraints";
import {
  createEdge,
  createNode,
  createNodeOrderAllocator,
} from "../core/graph/graph-factory";
import type {
  GraphEdge,
  GraphIntent,
  GraphModel,
  GraphNode,
  NodeId,
} from "../core/graph/model";
import type { SelectionState } from "../core/view/types";

const PASTE_OFFSET_PX = 32;

export type GraphClipboardPayload = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  indexBase: GraphModel["settings"]["indexBase"];
};

type PasteGraphResult = {
  command: GraphIntent;
  selection: SelectionState;
};

export function createGraphClipboardPayload(
  graph: GraphModel,
  selection: SelectionState,
): GraphClipboardPayload | null {
  const selectedNodeIds = new Set(selection.nodeIds);
  const selectedEdgeIds = new Set(selection.edgeIds);

  const nodes = graph.nodes.filter((node) => selectedNodeIds.has(node.id));
  const edges = graph.edges.filter(
    (edge) =>
      selectedEdgeIds.has(edge.id) ||
      (selectedNodeIds.has(edge.source) && selectedNodeIds.has(edge.target)),
  );

  if (nodes.length === 0 && edges.length === 0) {
    return null;
  }

  return {
    nodes,
    edges,
    indexBase: graph.settings.indexBase,
  };
}

export function createPasteGraphCommand(
  graph: GraphModel,
  payload: GraphClipboardPayload,
  pasteCount: number,
): PasteGraphResult | null {
  const offset = Math.max(1, pasteCount) * PASTE_OFFSET_PX;
  const nextOrder = createNodeOrderAllocator(graph.nodes);
  // Unselected endpoints keep their IDs. Copied vertices replace them here.
  const endpoints = new Map<NodeId, NodeId>();
  for (const node of graph.nodes) endpoints.set(node.id, node.id);
  const createdNodes = payload.nodes.map((node) => {
    const id = nanoid();
    const order = nextOrder();
    endpoints.set(node.id, id);
    return createNode({
      id,
      order,
      label:
        node.label === String(node.order + payload.indexBase)
          ? String(order + graph.settings.indexBase)
          : node.label,
      x: node.x + offset,
      y: node.y + offset,
      color: node.color,
    });
  });

  const candidates: GraphEdge[] = [];
  for (const edge of payload.edges) {
    const source = endpoints.get(edge.source);
    const target = endpoints.get(edge.target);
    if (!source || !target) continue;
    candidates.push(
      createEdge({
        ...edge,
        id: nanoid(),
        source,
        target,
        routing: edge.routing ? { ...edge.routing } : undefined,
      }),
    );
  }
  const createdEdges = filterAddableEdges(
    { ...graph, nodes: [...graph.nodes, ...createdNodes] },
    candidates,
  );

  if (createdNodes.length === 0 && createdEdges.length === 0) {
    return null;
  }

  return {
    command: {
      type: "put-graph-elements",
      label: "Paste graph selection",
      nodes: createdNodes,
      edges: createdEdges,
    },
    selection: {
      nodeIds: createdNodes.map((node) => node.id),
      edgeIds: createdEdges.map((edge) => edge.id),
    },
  };
}

import type { GraphModel } from "../../core/graph/model";
import type { SelectionState, SelectionTarget } from "../../core/view/types";

export function createEmptySelection(): SelectionState {
  return { nodeIds: [], edgeIds: [] };
}

export function createFullSelection(graph: GraphModel): SelectionState {
  return {
    nodeIds: graph.nodes.map((node) => node.id),
    edgeIds: graph.edges.map((edge) => edge.id),
  };
}

export function singleSelectionTarget({
  nodeIds,
  edgeIds,
}: SelectionState): SelectionTarget | null {
  if (nodeIds.length === 1 && edgeIds.length === 0)
    return { kind: "node", nodeId: nodeIds[0]! };
  if (edgeIds.length === 1 && nodeIds.length === 0)
    return { kind: "edge", edgeId: edgeIds[0]! };
  return null;
}

export function selectionForTarget(
  target: SelectionTarget,
  selection: SelectionState,
  mode: "replace" | "toggle" | "context",
): SelectionState {
  const key = target.kind === "node" ? "nodeIds" : "edgeIds";
  const id = target.kind === "node" ? target.nodeId : target.edgeId;
  const ids = selection[key];
  if (mode === "context" && ids.includes(id)) return selection;
  if (mode === "toggle")
    return {
      ...selection,
      [key]: ids.includes(id)
        ? ids.filter((item) => item !== id)
        : [...ids, id],
    };
  return target.kind === "node"
    ? { nodeIds: [target.nodeId], edgeIds: [] }
    : { nodeIds: [], edgeIds: [target.edgeId] };
}

export function pruneSelectionForGraph(
  selection: SelectionState,
  graph: GraphModel,
): SelectionState {
  if (selection.nodeIds.length === 0 && selection.edgeIds.length === 0)
    return selection;

  const nextSelection = {
    nodeIds: selection.nodeIds.length
      ? existingIds(selection.nodeIds, graph.nodes)
      : [],
    edgeIds: selection.edgeIds.length
      ? existingIds(selection.edgeIds, graph.edges)
      : [],
  };

  return nextSelection.nodeIds.length === selection.nodeIds.length &&
    nextSelection.edgeIds.length === selection.edgeIds.length
    ? selection
    : nextSelection;
}

function existingIds(ids: string[], elements: { id: string }[]) {
  if (ids.length === 1) {
    return elements.some(({ id }) => id === ids[0]) ? ids.slice() : [];
  }
  const available = new Set<string>();
  for (const { id } of elements) available.add(id);
  return ids.filter((id) => available.has(id));
}

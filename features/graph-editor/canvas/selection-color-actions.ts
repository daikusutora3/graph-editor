import type { GraphColor, GraphModel } from "../core/graph/model";
import type { SelectionState } from "../core/view/types";
import {
  setEdgesColorCommand,
  setNodesColorCommand,
  setSelectionColorsCommand,
} from "../core/graph/graph-intents";

export function selectionPalette(
  graph: GraphModel,
  nodeIds: ReadonlySet<string>,
  edgeIds: ReadonlySet<string>,
) {
  const colors = new Set<GraphColor>();
  function collect(
    items: GraphModel["nodes"] | GraphModel["edges"],
    ids: ReadonlySet<string>,
  ) {
    if (!ids.size) return false;
    let count = 0;
    for (const item of items) {
      if (!ids.has(item.id)) continue;
      colors.add(item.color ?? "paper");
      count++;
      if (colors.size > 1 || count === ids.size) break;
    }
    return count > 0;
  }
  const hasNodes = collect(graph.nodes, nodeIds);
  const hasEdges = collect(graph.edges, edgeIds);
  return {
    activeColor: colors.size === 1 ? colors.values().next().value! : null,
    mixedSelection: hasNodes && hasEdges,
    swatchKind: hasNodes ? "node" : "edge",
  } as const;
}

export function selectionColorCommand(
  selection: SelectionState,
  kind: "node" | "edge" | "mixed",
  color: GraphColor,
) {
  if (kind === "node") return setNodesColorCommand(selection.nodeIds, color);
  if (kind === "edge") return setEdgesColorCommand(selection.edgeIds, color);
  return setSelectionColorsCommand({
    nodeIds: selection.nodeIds,
    edgeIds: selection.edgeIds,
    nodeColor: color,
    edgeColor: color,
  });
}

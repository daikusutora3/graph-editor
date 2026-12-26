import {
  CornerLeftUp,
  CornerRightUp,
  ArrowLeftRight,
  Pencil,
  Trash2,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";

import type { Messages } from "../i18n/messages";
import type { GraphModel } from "../core/graph/model";
import type { SelectionState } from "../shell/state/editor-state";
import type { SyncContextSelectionTarget } from "./graph-canvas-types";

export function singleSelectionTarget({
  nodeIds,
  edgeIds,
}: SelectionState): SyncContextSelectionTarget | null {
  if (nodeIds.length === 1 && edgeIds.length === 0)
    return { kind: "node", nodeId: nodeIds[0]! };
  if (edgeIds.length === 1 && nodeIds.length === 0)
    return { kind: "edge", edgeId: edgeIds[0]! };
  return null;
}

export function selectionForTarget(
  target: SyncContextSelectionTarget,
  selection: SelectionState,
): SelectionState {
  if (target.kind === "node" && selection.nodeIds.includes(target.nodeId))
    return selection;
  if (target.kind === "edge" && selection.edgeIds.includes(target.edgeId))
    return selection;
  return target.kind === "node"
    ? { nodeIds: [target.nodeId], edgeIds: [] }
    : { nodeIds: [], edgeIds: [target.edgeId] };
}

export type SelectionActionId =
  "edit" | "reverse" | "bend-left" | "bend-right" | "reset-curve" | "delete";

type SelectionActionDefinition = {
  id: SelectionActionId;
  icon: LucideIcon;
  label: string;
  kbd?: string;
  danger?: boolean;

  menuOnly?: boolean;
};

export function describeSelection(
  graph: GraphModel,
  selection: SelectionState,
  messages: Messages,
) {
  const nodeCount = selection.nodeIds.length;
  const edgeCount = selection.edgeIds.length;
  const chrome = messages.chrome.selection;

  if (nodeCount === 1 && edgeCount === 0) {
    const node = graph.nodes.find((item) => item.id === selection.nodeIds[0]);
    return node?.label
      ? chrome.node(node.label)
      : messages.canvas.unlabeledNode;
  }

  if (edgeCount === 1 && nodeCount === 0) {
    const edge = graph.edges.find((item) => item.id === selection.edgeIds[0]);
    const source = graph.nodes.find((item) => item.id === edge?.source);
    const target = graph.nodes.find((item) => item.id === edge?.target);
    return chrome.edge(source?.label ?? "", target?.label ?? "");
  }

  if (nodeCount > 0 && edgeCount > 0) {
    return chrome.mixed(nodeCount, edgeCount);
  }

  return nodeCount > 0 ? chrome.nodes(nodeCount) : chrome.edges(edgeCount);
}

export function resolveSelectionActions(
  graph: GraphModel,
  selection: SelectionState,
  messages: Messages,
): SelectionActionDefinition[] {
  const selectedEdgeIds = new Set(selection.edgeIds);
  const selectedEdges = graph.edges.filter((edge) =>
    selectedEdgeIds.has(edge.id),
  );
  const target = singleSelectionTarget(selection);
  const canEditNode = target?.kind === "node";
  const canEditEdge = target?.kind === "edge";
  const canReverse =
    graph.settings.directed &&
    selectedEdges.some((edge) => edge.source !== edge.target);
  const manuallyRouted =
    canEditEdge && selectedEdges[0]?.routing?.bowPx != null;
  const actions: SelectionActionDefinition[] = [];

  if (canReverse) {
    actions.push({
      id: "reverse",
      icon: ArrowLeftRight,
      label: messages.canvas.reverseEdges,
    });
  }

  if (target) {
    actions.push({
      id: "edit",
      icon: Pencil,
      label:
        !canEditNode && graph.settings.weighted
          ? messages.chrome.selection.weight
          : messages.chrome.selection.label,
      kbd: "↵",
    });
  }

  if (canEditEdge && selectedEdges[0]?.source !== selectedEdges[0]?.target) {
    actions.push(
      {
        id: "bend-left",
        icon: CornerLeftUp,
        label: messages.canvas.bendEdgeLeft,
        menuOnly: true,
      },
      {
        id: "bend-right",
        icon: CornerRightUp,
        label: messages.canvas.bendEdgeRight,
        menuOnly: true,
      },
    );
  }

  if (manuallyRouted) {
    actions.push({
      id: "reset-curve",
      icon: RotateCcw,
      label: messages.canvas.resetEdgeCurve,
    });
  }

  actions.push({
    id: "delete",
    icon: Trash2,
    label: messages.common.delete,
    kbd: "⌫",
    danger: true,
  });

  return actions;
}

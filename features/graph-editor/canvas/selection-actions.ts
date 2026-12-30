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
import type { SelectionState } from "../core/view/types";
import { singleSelectionTarget } from "../shell/state/editor-selection";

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
  const target = singleSelectionTarget(selection);

  if (target?.kind === "node") {
    const node = graph.nodes.find((item) => item.id === target.nodeId);
    return node?.label
      ? chrome.node(node.label)
      : messages.canvas.unlabeledNode;
  }

  if (target?.kind === "edge") {
    const edge = graph.edges.find((item) => item.id === target.edgeId);
    const source = graph.nodes.find((item) => item.id === edge?.source);
    const end = graph.nodes.find((item) => item.id === edge?.target);
    return chrome.edge(source?.label ?? "", end?.label ?? "");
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
  selectedEdgeIds?: ReadonlySet<string>,
): SelectionActionDefinition[] {
  const target = singleSelectionTarget(selection);
  const edge =
    target?.kind === "edge"
      ? graph.edges.find((item) => item.id === target.edgeId)
      : undefined;
  const canBend = edge !== undefined && edge.source !== edge.target;
  let canReverse = graph.settings.directed && canBend;
  if (!target && graph.settings.directed && selection.edgeIds.length > 0) {
    const selectedIds = selectedEdgeIds ?? new Set(selection.edgeIds);
    canReverse = graph.edges.some(
      (item) => item.source !== item.target && selectedIds.has(item.id),
    );
  }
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
        target.kind === "edge" && graph.settings.weighted
          ? messages.chrome.selection.weight
          : messages.chrome.selection.label,
      kbd: "↵",
    });
  }

  if (canBend) {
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

  if (edge?.routing?.bowPx != null) {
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

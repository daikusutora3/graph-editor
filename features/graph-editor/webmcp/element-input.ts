import {
  SELECTABLE_EDGE_COLORS,
  SELECTABLE_NODE_COLORS,
} from "../core/graph/colors";
import {
  GRAPH_MAX_ABS_COORDINATE,
  isGraphPosition,
  type GraphPosition,
} from "../core/graph/graph-coordinates";
import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_NODES,
  isGraphText,
} from "../core/graph/graph-limits";
import type { GraphColor } from "../core/graph/model";
import type { SelectionState } from "../core/view/types";
import { fail, hasOnly, isRecord } from "./tool-primitives";

export const coordinateSchema = {
  type: "number",
  minimum: -GRAPH_MAX_ABS_COORDINATE,
  maximum: GRAPH_MAX_ABS_COORDINATE,
};

export function isPosition(value: unknown): value is GraphPosition {
  return (
    isRecord(value) && hasOnly(value, ["x", "y"]) && isGraphPosition(value)
  );
}

export function isNodeColor(value: unknown): value is GraphColor {
  return (
    typeof value === "string" &&
    SELECTABLE_NODE_COLORS.includes(value as GraphColor)
  );
}

export function isEdgeColor(value: unknown): value is GraphColor {
  return (
    typeof value === "string" &&
    SELECTABLE_EDGE_COLORS.includes(value as GraphColor)
  );
}

export function isLabel(value: unknown): value is string {
  return typeof value === "string" && isGraphText(value.trim());
}

export function isWeight(value: unknown): value is string | number {
  return (
    isLabel(value) || (typeof value === "number" && Number.isFinite(value))
  );
}

export const batchSelectionRevisionSchema = {
  type: "string",
  description:
    "The selection.revision from get_graph_summary; required for selectedNodes or selectedEdges.",
};

export function hasBatchOptions<Input extends Record<string, unknown>>(
  input: Input,
): input is Input & {
  expectedRevision: string;
  nodes?: unknown[];
  edges?: unknown[];
} {
  const {
    expectedRevision,
    nodes,
    edges,
    selectedNodes,
    selectedEdges,
    expectedSelectionRevision,
  } = input;
  return (
    typeof expectedRevision === "string" &&
    (input.allNodes === undefined || typeof input.allNodes === "boolean") &&
    (input.allEdges === undefined || typeof input.allEdges === "boolean") &&
    (selectedNodes === undefined || typeof selectedNodes === "boolean") &&
    (selectedEdges === undefined || typeof selectedEdges === "boolean") &&
    (expectedSelectionRevision === undefined ||
      typeof expectedSelectionRevision === "string") &&
    (nodes === undefined ||
      (Array.isArray(nodes) && nodes.length <= GRAPH_MAX_NODES)) &&
    (edges === undefined ||
      (Array.isArray(edges) && edges.length <= GRAPH_MAX_EDGES))
  );
}

export function missingSelectionRevision(input: unknown) {
  if (
    isRecord(input) &&
    (input.selectedNodes === true || input.selectedEdges === true) &&
    typeof input.expectedSelectionRevision !== "string"
  )
    return fail(
      "invalid-input",
      "Selected targets require expectedSelectionRevision from selection.revision in get_graph_summary.",
    );
}

export function targetModeCount(
  list: unknown,
  filter: unknown,
  selected: unknown,
  all?: unknown,
) {
  return (
    Number(list !== undefined) +
    Number(filter !== undefined) +
    Number(selected === true) +
    Number(all === true)
  );
}

export function selectionIsEmpty(
  input: Record<string, unknown>,
  selection: SelectionState,
) {
  const nodes = input.selectedNodes === true;
  const edges = input.selectedEdges === true;
  return (
    (nodes || edges) &&
    !(nodes && selection.nodeIds.length) &&
    !(edges && selection.edgeIds.length)
  );
}

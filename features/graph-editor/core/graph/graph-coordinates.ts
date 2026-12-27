import type { NodeId, NodePositionMap } from "./model";

export type GraphPosition = NodePositionMap[NodeId];

export const GRAPH_MAX_ABS_COORDINATE = 1_000_000_000;

export function isGraphCoordinate(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= GRAPH_MAX_ABS_COORDINATE
  );
}

export function isGraphPosition(value: unknown): value is GraphPosition {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<GraphPosition>;
  return isGraphCoordinate(point.x) && isGraphCoordinate(point.y);
}

export function hasGraphCoordinatePositions(points: readonly unknown[]) {
  for (const point of points) if (!isGraphPosition(point)) return false;
  return true;
}

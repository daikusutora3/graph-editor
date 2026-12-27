import type { GraphPosition } from "../core/graph/graph-coordinates";
import type { NodeId, NodePositionMap } from "../core/graph/model";

export function pointOnCircle(
  index: number,
  count: number,
  radius: number,
): GraphPosition {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
  };
}

export function ringPositions(
  ids: readonly NodeId[],
  radius: number,
): NodePositionMap {
  return Object.fromEntries(
    ids.map((id, i) => [id, pointOnCircle(i, ids.length, radius)]),
  );
}

export function columnPositions(
  columns: readonly (readonly NodeId[])[],
  { columnGap = 150, rowGap = 92 } = {},
): NodePositionMap {
  const positions = new Map<NodeId, GraphPosition>();
  columns.forEach((column, columnIndex) => {
    const x = (columnIndex - (columns.length - 1) / 2) * columnGap;
    column.forEach((id, row) => {
      positions.set(id, { x, y: (row - (column.length - 1) / 2) * rowGap });
    });
  });
  return Object.fromEntries(positions);
}

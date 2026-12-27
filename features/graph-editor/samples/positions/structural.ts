import type { NodeId, NodePositionMap } from "../../core/graph/model";
import { fixedPositions, layoutPoint } from "../basic-samples";
import { PERMUTATION_ORDER } from "../generators/structural";
import { doubleCirclePositions, pathPositions } from "./standard";

export function gemPositions(nodeIds: NodeId[]): NodePositionMap {
  return {
    ...pathPositions(nodeIds.slice(0, 4), 116),
    [nodeIds[4]]: { x: 0, y: -150 },
  };
}

export function dodecahedralPositions(nodeIds: NodeId[]): NodePositionMap {
  const rings = [
    { count: 5, radius: 240, start: -Math.PI / 2 },
    { count: 10, radius: 150, start: -Math.PI / 2 },
    { count: 5, radius: 70, start: (-3 * Math.PI) / 10 },
  ];
  return fixedPositions(
    nodeIds,
    rings.flatMap(({ count, radius, start }) =>
      Array.from({ length: count }, (_, index) => {
        const angle = start + (index * 2 * Math.PI) / count;
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      }),
    ),
  );
}

export function clebschPositions(nodeIds: NodeId[]): NodePositionMap {
  const outerIndexes = [0, 1, 3, 2, 6, 7, 5, 4];
  const innerIndexes = outerIndexes.map((index) => 15 - index);

  return doubleCirclePositions(
    outerIndexes.map((index) => nodeIds[index]).filter(Boolean),
    innerIndexes.map((index) => nodeIds[index]).filter(Boolean),
    235,
    112,
  );
}

export function petersenPositions(ids: NodeId[]): NodePositionMap {
  const points = Array.from({ length: 5 }, (_, index) => layoutPoint(index, 5));
  return fixedPositions(
    ids,
    points.flatMap(({ x, y }) => [
      { x, y },
      { x: Math.round(x * 0.46), y: Math.round(y * 0.46) },
    ]),
  );
}

export function permutationPositions(nodeIds: NodeId[]): NodePositionMap {
  const rowGap = 58;
  const columnGap = 96;

  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      {
        x: (index - (nodeIds.length - 1) / 2) * columnGap,
        y: ((PERMUTATION_ORDER[index] ?? index + 1) - 3.5) * rowGap,
      },
    ]),
  );
}

import { fixedPositions, layoutPoint, type Point } from "../basic-samples";
import type { NodeId } from "../../core/graph/model";
import { pathPositions, doubleCirclePositions } from "./standard";

export function prismPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    [nodeIds[0]]: { x: 0, y: -200 },
    [nodeIds[1]]: { x: -190, y: 120 },
    [nodeIds[2]]: { x: 190, y: 120 },
    [nodeIds[3]]: { x: 0, y: -85 },
    [nodeIds[4]]: { x: -82, y: 55 },
    [nodeIds[5]]: { x: 82, y: 55 },
  };
}

export function tetrahedralPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  const x = Math.sqrt(3) * 100;
  return fixedPositions(nodeIds, [
    { x: -x, y: 100 },
    { x, y: 100 },
    { x: 0, y: -200 },
    { x: 0, y: 0 },
  ]);
}

export function diamondPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    [nodeIds[0]]: { x: -125, y: 0 },
    [nodeIds[1]]: { x: 125, y: 0 },
    [nodeIds[2]]: { x: 0, y: -135 },
    [nodeIds[3]]: { x: 0, y: 135 },
  };
}

export function pawPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    [nodeIds[0]]: { x: -90, y: 70 },
    [nodeIds[1]]: { x: 90, y: 70 },
    [nodeIds[2]]: { x: 0, y: -85 },
    [nodeIds[3]]: { x: 170, y: -150 },
  };
}

export function bullPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    [nodeIds[0]]: { x: -90, y: 70 },
    [nodeIds[1]]: { x: 90, y: 70 },
    [nodeIds[2]]: { x: 0, y: -85 },
    [nodeIds[3]]: { x: -185, y: -80 },
    [nodeIds[4]]: { x: 185, y: -80 },
  };
}

export function houseXPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    [nodeIds[0]]: { x: -150, y: 110 },
    [nodeIds[1]]: { x: 150, y: 110 },
    [nodeIds[2]]: { x: 150, y: -50 },
    [nodeIds[3]]: { x: -150, y: -50 },
    [nodeIds[4]]: { x: 0, y: -180 },
  };
}

export function gemPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return {
    ...pathPositions(nodeIds.slice(0, 4), 116),
    [nodeIds[4]]: { x: 0, y: -150 },
  };
}

export function octahedralPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  const x = Math.sqrt(3) / 2;

  return fixedPositions(nodeIds, [
    { x: 0, y: -240 },
    { x: x * 75, y: -37.5 },
    { x: x * 240, y: 120 },
    { x: 0, y: 75 },
    { x: -x * 240, y: 120 },
    { x: -x * 75, y: -37.5 },
  ]);
}

export function icosahedralPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  const x = Math.sqrt(3) / 2;

  return fixedPositions(nodeIds, [
    { x: 0, y: -320 },
    { x: x * 320, y: 160 },
    { x: -x * 320, y: 160 },
    { x: -x * 115, y: -57.5 },
    { x: 0, y: -115 },
    { x: x * 115, y: -57.5 },
    { x: 0, y: 115 },
    { x: -x * 115, y: 57.5 },
    { x: -x * 45, y: -22.5 },
    { x: x * 45, y: -22.5 },
    { x: x * 115, y: 57.5 },
    { x: 0, y: 45 },
  ]);
}

export function moserSpindlePositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  const points = [
    { x: -156, y: -41 },
    { x: 0, y: -131 },
    { x: 0, y: 49 },
    { x: 156, y: -41 },
    { x: -24, y: -30 },
    { x: 76, y: 120 },
    { x: -104, y: 131 },
  ];

  return fixedPositions(nodeIds, points);
}

export function dodecahedralPositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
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

export function clebschPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  const outerIndexes = [0, 1, 3, 2, 6, 7, 5, 4];
  const innerIndexes = outerIndexes.map((index) => 15 - index);

  return doubleCirclePositions(
    outerIndexes.map((index) => nodeIds[index]).filter(Boolean),
    innerIndexes.map((index) => nodeIds[index]).filter(Boolean),
    235,
    112,
  );
}

export function petersenPositions(ids: NodeId[]): Record<NodeId, Point> {
  const points = Array.from({ length: 5 }, (_, index) => layoutPoint(index, 5));
  return fixedPositions(
    ids,
    points.flatMap(({ x, y }) => [
      { x, y },
      { x: Math.round(x * 0.46), y: Math.round(y * 0.46) },
    ]),
  );
}

import type { GraphModel, GraphSettings } from "../../core/graph/model";
import { createGraphFromEdges } from "./construction";

export const UNIT_DISK_POINTS = [
  { x: -160, y: -40 },
  { x: -70, y: -80 },
  { x: -80, y: 20 },
  { x: 20, y: -40 },
  { x: 110, y: -80 },
  { x: 120, y: 20 },
  { x: 210, y: -40 },
] as const;

function chordEndpointsCross(
  first: readonly [number, number],
  second: readonly [number, number],
): boolean {
  const [a, b] = [...first].sort((x, y) => x - y);
  const [c, d] = [...second].sort((x, y) => x - y);

  return (a < c && c < b && b < d) || (c < a && a < d && d < b);
}

function pointLiesOnCircularArc(
  point: number,
  [start, end]: readonly [number, number],
): boolean {
  return start <= end
    ? start <= point && point <= end
    : point >= start || point <= end;
}

function circularArcsIntersect(
  first: readonly [number, number],
  second: readonly [number, number],
): boolean {
  return (
    pointLiesOnCircularArc(first[0], second) ||
    pointLiesOnCircularArc(first[1], second) ||
    pointLiesOnCircularArc(second[0], first) ||
    pointLiesOnCircularArc(second[1], first)
  );
}

export function createCircleGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const chords = [
    [2, 6],
    [4, 12],
    [1, 9],
    [7, 11],
    [5, 8],
    [0, 3],
    [10, 13],
  ] as const;
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < chords.length; source += 1) {
    for (let target = source + 1; target < chords.length; target += 1) {
      if (chordEndpointsCross(chords[source], chords[target])) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(chords.length, edges, settings);
}

export function createCircularArcGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const arcs = [
    [0, 3.2],
    [2, 5],
    [3, 6.2],
    [6, 9.2],
    [8.5, 11],
    [9, 1],
  ] as const;
  const edges: Array<readonly [number, number]> = [];

  for (let source = 0; source < arcs.length; source += 1) {
    for (let target = source + 1; target < arcs.length; target += 1) {
      if (circularArcsIntersect(arcs[source], arcs[target])) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(arcs.length, edges, settings);
}

export function createUnitDiskGraph(
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const edges: Array<readonly [number, number]> = [];
  const radius = 125;

  for (let source = 0; source < UNIT_DISK_POINTS.length; source += 1) {
    for (
      let target = source + 1;
      target < UNIT_DISK_POINTS.length;
      target += 1
    ) {
      const dx = UNIT_DISK_POINTS[source].x - UNIT_DISK_POINTS[target].x;
      const dy = UNIT_DISK_POINTS[source].y - UNIT_DISK_POINTS[target].y;
      if (Math.hypot(dx, dy) <= radius) {
        edges.push([source, target]);
      }
    }
  }

  return createGraphFromEdges(UNIT_DISK_POINTS.length, edges, settings);
}

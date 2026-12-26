import type { NodeId } from "../../core/graph/model";
import { fixedPositions, type Point } from "../basic-samples";
import { PERMUTATION_ORDER } from "../generators/structural";

export function chordalPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: 0, y: -180 },
    { x: -175, y: 120 },
    { x: 0, y: 12 },
    { x: 175, y: 120 },
    { x: -95, y: 55 },
    { x: 95, y: 55 },
  ]);
}

export function intervalPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -210, y: -82 },
    { x: -210, y: 82 },
    { x: -75, y: 0 },
    { x: 65, y: 0 },
    { x: 190, y: -66 },
    { x: 310, y: 52 },
  ]);
}

export function cographPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -170, y: -85 },
    { x: -60, y: -145 },
    { x: -60, y: -25 },
    { x: 120, y: -90 },
    { x: 220, y: -90 },
    { x: 45, y: 110 },
  ]);
}

export function lineGraphPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -240, y: -84 },
    { x: -80, y: -84 },
    { x: 80, y: -84 },
    { x: 240, y: -84 },
    { x: -240, y: 84 },
    { x: -80, y: 84 },
    { x: 80, y: 84 },
    { x: 240, y: 84 },
  ]);
}

export function thresholdPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -155, y: -95 },
    { x: 35, y: -115 },
    { x: -215, y: 105 },
    { x: -55, y: 25 },
    { x: 135, y: 45 },
    { x: 260, y: 150 },
  ]);
}

export function dagPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -220, y: 0 },
    { x: -80, y: -85 },
    { x: -80, y: 85 },
    { x: 80, y: -85 },
    { x: 80, y: 85 },
    { x: 220, y: 0 },
  ]);
}

export function sccDemoPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -220, y: -70 },
    { x: -280, y: 34 },
    { x: -160, y: 34 },
    { x: 0, y: -52 },
    { x: 0, y: 52 },
    { x: 220, y: -52 },
    { x: 220, y: 52 },
  ]);
}

export function flowNetworkPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -260, y: 0 },
    { x: -90, y: -90 },
    { x: -90, y: 90 },
    { x: 90, y: -90 },
    { x: 90, y: 90 },
    { x: 260, y: 0 },
  ]);
}

export function weightedGraphPositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -245, y: 0 },
    { x: -100, y: -115 },
    { x: -95, y: 95 },
    { x: 80, y: -86 },
    { x: 95, y: 105 },
    { x: 245, y: 0 },
  ]);
}

export function barbellPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -285, y: -100 },
    { x: -285, y: 100 },
    { x: -145, y: 0 },
    { x: -230, y: 0 },
    { x: 145, y: 0 },
    { x: 285, y: -100 },
    { x: 285, y: 100 },
    { x: 230, y: 0 },
  ]);
}

export function permutationPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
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

export function comparabilityPositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -145, y: 130 },
    { x: 145, y: 130 },
    { x: -220, y: 0 },
    { x: 0, y: 0 },
    { x: 220, y: 0 },
    { x: -85, y: -135 },
    { x: 85, y: -135 },
  ]);
}

export function distanceHereditaryPositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -95, y: -95 },
    { x: 95, y: -95 },
    { x: 95, y: 95 },
    { x: -95, y: 95 },
    { x: -235, y: -95 },
    { x: 235, y: 95 },
    { x: 0, y: 185 },
    { x: 0, y: -185 },
  ]);
}

export function planarPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -220, y: -145 },
    { x: 220, y: -145 },
    { x: 230, y: 150 },
    { x: -230, y: 150 },
    { x: -78, y: -35 },
    { x: 78, y: -35 },
    { x: 0, y: 82 },
  ]);
}

export function blockPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -210, y: 0 },
    { x: -110, y: -105 },
    { x: -90, y: 45 },
    { x: 30, y: -70 },
    { x: 70, y: 75 },
    { x: 190, y: -15 },
    { x: 205, y: 130 },
  ]);
}

export function cactusPositions(nodeIds: NodeId[]): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -235, y: 5 },
    { x: -145, y: -100 },
    { x: -95, y: 55 },
    { x: 10, y: -95 },
    { x: 120, y: -45 },
    { x: 85, y: 85 },
    { x: 190, y: 50 },
    { x: 260, y: -45 },
    { x: 330, y: 50 },
  ]);
}

export function seriesParallelPositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: -245, y: 0 },
    { x: -110, y: -135 },
    { x: 105, y: -135 },
    { x: 0, y: 0 },
    { x: -145, y: 135 },
    { x: 0, y: 135 },
    { x: 145, y: 135 },
    { x: 245, y: 0 },
  ]);
}

export function partialKTreePositions(
  nodeIds: NodeId[],
): Record<NodeId, Point> {
  return fixedPositions(nodeIds, [
    { x: 104, y: -41 },
    { x: -17, y: 0 },
    { x: -220, y: -81 },
    { x: 64, y: 41 },
    { x: -98, y: 41 },
    { x: 185, y: -81 },
    { x: -17, y: 122 },
  ]);
}

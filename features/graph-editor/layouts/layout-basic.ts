import { resolveNodeOverlaps } from "./resolve-node-overlaps";
import type { GraphModel, NodeId } from "../core/graph/model";
import { degreeMap, orderedNodeIds } from "../core/graph/graph-analysis";
import {
  circleRadiusForSpacing,
  layoutCircle,
  LAYOUT_CIRCLE_MIN_RADIUS,
  LAYOUT_NODE_CLEARANCE,
} from "./layout-geometry";

export function layoutGrid(nodeIds: NodeId[]) {
  const columns = Math.ceil(Math.sqrt(nodeIds.length));

  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      {
        x: (index % columns) * 128,
        y: Math.floor(index / columns) * 104,
      },
    ]),
  ) as Record<NodeId, { x: number; y: number }>;
}

export function layoutConcentric(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  const degree = degreeMap(model);
  const positions = new Map<NodeId, { x: number; y: number }>();
  const degreeValues = [
    ...new Set(nodeIds.map((nodeId) => degree.get(nodeId)!)),
  ].sort((a, b) => b - a);

  if (nodeIds.length <= 1) return layoutCircle(nodeIds, 0);
  if (degreeValues.length <= 1) {
    return layoutCircle(nodeIds, LAYOUT_CIRCLE_MIN_RADIUS);
  }

  let previousRadius = 0;
  let hasPreviousShell = false;

  degreeValues.forEach((degreeValue) => {
    const shell = nodeIds.filter(
      (nodeId) => degree.get(nodeId) === degreeValue,
    );

    if (!hasPreviousShell && shell.length === 1) {
      positions.set(shell[0], { x: 0, y: 0 });
      hasPreviousShell = true;
      return;
    }

    const effectiveRadius = Math.max(
      hasPreviousShell ? previousRadius + LAYOUT_NODE_CLEARANCE : 80,
      circleRadiusForSpacing(shell.length),
    );
    previousRadius = effectiveRadius;
    hasPreviousShell = true;

    shell.forEach((nodeId, nodeIndex) => {
      const angle = (Math.PI * 2 * nodeIndex) / shell.length - Math.PI / 2;

      positions.set(nodeId, {
        x: Math.round(Math.cos(angle) * effectiveRadius),
        y: Math.round(Math.sin(angle) * effectiveRadius),
      });
    });
  });

  return Object.fromEntries(positions);
}

export function layoutLine(model: GraphModel) {
  return layoutPathIds(orderedNodeIds(model));
}

function layoutPathIds(nodeIds: NodeId[]) {
  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      {
        x: (index - (nodeIds.length - 1) / 2) * 128,
        y: 0,
      },
    ]),
  ) as Record<NodeId, { x: number; y: number }>;
}

export function layoutSpread(model: GraphModel) {
  return resolveNodeOverlaps(model).positions;
}

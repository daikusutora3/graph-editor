import type { GraphPosition } from "../core/graph/graph-coordinates";
import type { GraphModel, NodeId, NodePositionMap } from "../core/graph/model";
import { degreeMap, orderedNodeIds } from "../core/graph/graph-analysis";
import {
  circleRadiusForSpacing,
  layoutCircle,
  LAYOUT_CIRCLE_MIN_RADIUS,
  LAYOUT_NODE_CLEARANCE,
} from "./layout-geometry";
import { pointOnCircle } from "./node-positions";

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
  ) as NodePositionMap;
}

export function layoutConcentric(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  if (nodeIds.length <= 1) return layoutCircle(nodeIds, 0);

  const degree = degreeMap(model);
  const shells = new Map<number, NodeId[]>();
  for (const id of nodeIds) {
    const value = degree.get(id)!;
    const shell = shells.get(value);
    if (shell) shell.push(id);
    else shells.set(value, [id]);
  }
  if (shells.size === 1) return layoutCircle(nodeIds, LAYOUT_CIRCLE_MIN_RADIUS);

  const positions = new Map<NodeId, GraphPosition>();
  let radius = 0;
  const degrees = [...shells.keys()].sort((a, b) => b - a);
  degrees.forEach((value, index) => {
    const shell = shells.get(value)!;
    if (index === 0 && shell.length === 1) {
      positions.set(shell[0], { x: 0, y: 0 });
      return;
    }
    radius = Math.max(
      index === 0 ? 80 : radius + LAYOUT_NODE_CLEARANCE,
      circleRadiusForSpacing(shell.length),
    );
    shell.forEach((id, i) =>
      positions.set(id, pointOnCircle(i, shell.length, radius)),
    );
  });

  return Object.fromEntries(positions);
}

export function layoutLine(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      {
        x: (index - (nodeIds.length - 1) / 2) * 128,
        y: 0,
      },
    ]),
  ) as NodePositionMap;
}

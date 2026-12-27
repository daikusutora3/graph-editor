import { columnPositions } from "../../layouts/node-positions";
import { circlePositions, fixedPositions } from "../basic-samples";
import type { NodeId, NodePositionMap } from "../../core/graph/model";
import type { GraphPosition } from "../../core/graph/graph-coordinates";
import { hammingWeight } from "../generators/algebraic";

export function pathPositions(nodeIds: NodeId[], gap = 128): NodePositionMap {
  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      {
        x: (index - (nodeIds.length - 1) / 2) * gap,
        y: 0,
      },
    ]),
  );
}

export function starPositions([center, ...leaves]: NodeId[]): NodePositionMap {
  return center
    ? { [center]: { x: 0, y: 0 }, ...circlePositions(leaves, 170) }
    : {};
}

export function bipartitePositions(
  leftIds: NodeId[],
  rightIds: NodeId[],
): NodePositionMap {
  return columnPositions([leftIds, rightIds], { columnGap: 180 });
}

export function multipartitePositions(parts: NodeId[][]): NodePositionMap {
  if (parts.length === 3 && parts.every((part, i) => part.length === i + 1)) {
    return fixedPositions(parts.flat(), [
      { x: 0, y: -180 },
      { x: -220, y: 35 },
      { x: -150, y: 165 },
      { x: 165, y: -25 },
      { x: 245, y: 95 },
      { x: 125, y: 185 },
    ]);
  }

  return columnPositions(parts, { rowGap: 96 });
}

export function fanPositions(nodeIds: NodeId[]): NodePositionMap {
  return {
    ...pathPositions(nodeIds.slice(0, -1), 108),
    [nodeIds[nodeIds.length - 1]]: { x: 0, y: -160 },
  };
}

export function friendshipPositions(
  nodeIds: NodeId[],
  triangleCount: number,
): NodePositionMap {
  const positions = new Map<NodeId, GraphPosition>();
  positions.set(nodeIds[0], { x: 0, y: 0 });

  for (let index = 0; index < triangleCount; index += 1) {
    const angle = (Math.PI * 2 * index) / triangleCount - Math.PI / 2;
    const tangent = angle + Math.PI / 2;
    const radius = Math.max(170, triangleCount * 20);
    const center = {
      x: Math.round(Math.cos(angle) * radius),
      y: Math.round(Math.sin(angle) * radius),
    };
    const first = nodeIds[index * 2 + 1];
    const second = nodeIds[index * 2 + 2];

    if (first) {
      positions.set(first, {
        x: center.x + Math.round(Math.cos(tangent) * 44),
        y: center.y + Math.round(Math.sin(tangent) * 44),
      });
    }
    if (second) {
      positions.set(second, {
        x: center.x - Math.round(Math.cos(tangent) * 44),
        y: center.y - Math.round(Math.sin(tangent) * 44),
      });
    }
  }

  return Object.fromEntries(positions);
}

export function hypercubePositions(
  nodeIds: NodeId[],
  dimension: number,
): NodePositionMap {
  const layers: NodeId[][] = Array.from({ length: dimension + 1 }, () => []);

  nodeIds.forEach((nodeId, index) => {
    const weight = hammingWeight(index);
    layers[weight]?.push(nodeId);
  });

  return columnPositions(layers);
}

export function caterpillarPositions(
  nodeIds: NodeId[],
  spineCount: number,
): NodePositionMap {
  const positions = new Map<NodeId, GraphPosition>();
  const spineGap = 112;

  nodeIds.slice(0, spineCount).forEach((nodeId, index) => {
    positions.set(nodeId, {
      x: (index - (spineCount - 1) / 2) * spineGap,
      y: 0,
    });
  });

  for (let index = spineCount; index < nodeIds.length; index += 1) {
    const leafIndex = index - spineCount;
    const spineIndex = Math.floor(leafIndex / 2);
    const side = leafIndex % 2 === 0 ? -1 : 1;
    positions.set(nodeIds[index], {
      x: (spineIndex - (spineCount - 1) / 2) * spineGap,
      y: side * 100,
    });
  }

  return Object.fromEntries(positions);
}

export function mycielskiPositions(nodeIds: NodeId[]): NodePositionMap {
  const baseCount = Math.floor((nodeIds.length - 1) / 2);
  const originalIds = nodeIds.slice(0, baseCount);
  const copyIds = nodeIds.slice(baseCount, baseCount * 2);
  const rootId = nodeIds[baseCount * 2];

  return {
    ...circlePositions(originalIds, 210),
    ...circlePositions(copyIds, 115),
    ...(rootId ? { [rootId]: { x: 0, y: 0 } } : {}),
  };
}

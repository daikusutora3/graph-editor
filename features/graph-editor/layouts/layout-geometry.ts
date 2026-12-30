import type { GraphPosition } from "../core/graph/graph-coordinates";
import type { GraphNode, NodeId, NodePositionMap } from "../core/graph/model";
import { nodeGeometryWidth, NODE_SIZE_PX } from "../core/graph/node-size";
import { tryRustNodeClearance } from "../compute/wasm-layouts";
import { ringPositions } from "./node-positions";

export const LAYOUT_NODE_CLEARANCE = 104;
export const LAYOUT_COMPONENT_GAP = 180;
export const LAYOUT_CIRCLE_MIN_RADIUS = 120;

export function layoutCircle(nodeIds: NodeId[], minimumRadius: number) {
  if (nodeIds.length <= 1) {
    return Object.fromEntries(
      nodeIds.map((nodeId) => [nodeId, { x: 0, y: 0 }]),
    ) as NodePositionMap;
  }

  return ringPositions(
    nodeIds,
    layoutCircleRadius(nodeIds.length, minimumRadius),
  );
}

export function layoutCircleRadius(
  nodeCount: number,
  minimum = LAYOUT_CIRCLE_MIN_RADIUS,
) {
  return Math.max(minimum, nodeCount * 20, circleRadiusForSpacing(nodeCount));
}

export function circleRadiusForSpacing(nodeCount: number) {
  if (nodeCount <= 1) return 0;

  return Math.ceil(LAYOUT_NODE_CLEARANCE / (2 * Math.sin(Math.PI / nodeCount)));
}

export function pseudoRandom(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export function normalizePositions(positions: NodePositionMap) {
  const entries = Object.entries(positions);
  if (entries.length === 0) return positions;

  const center = entries.reduce(
    (sum, [, point]) => ({
      x: sum.x + point.x / entries.length,
      y: sum.y + point.y / entries.length,
    }),
    { x: 0, y: 0 },
  );

  return Object.fromEntries(
    entries.map(([nodeId, point]) => [
      nodeId,
      {
        x: Math.round(point.x - center.x),
        y: Math.round(point.y - center.y),
      },
    ]),
  ) as NodePositionMap;
}

export function normalizeForcePositions(
  positions: NodePositionMap,
  edges: ReadonlyArray<readonly [NodeId, NodeId]>,
  targetEdgeLength: number,
) {
  let normalized = normalizePositions(positions);
  const edgeLengths = edges
    .map(([source, target]) => {
      const sourcePoint = normalized[source];
      const targetPoint = normalized[target];

      if (!sourcePoint || !targetPoint) return 0;

      return Math.hypot(
        sourcePoint.x - targetPoint.x,
        sourcePoint.y - targetPoint.y,
      );
    })
    .filter((length) => length > 1)
    .sort((a, b) => a - b);
  const medianEdgeLength = median(edgeLengths);

  if (medianEdgeLength > 0) {
    normalized = scalePositions(
      normalized,
      targetEdgeLength / medianEdgeLength,
    );
  }

  const nearestDistance = nearestNodeDistance(normalized);

  if (nearestDistance > 0 && nearestDistance < LAYOUT_NODE_CLEARANCE) {
    normalized = scalePositions(
      normalized,
      LAYOUT_NODE_CLEARANCE / nearestDistance,
    );
  }

  return normalized;
}

export function packPositionGroups(groups: NodePositionMap[]) {
  if (groups.length <= 1) {
    return normalizePositions(groups[0] ?? {});
  }

  const bounds = groups.map(positionBounds);
  const columns = Math.ceil(Math.sqrt(groups.length));
  const columnWidths = Array.from({ length: columns }, () => 0);
  const rowCount = Math.ceil(groups.length / columns);
  const rowHeights = Array.from({ length: rowCount }, () => 0);

  bounds.forEach((bound, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);

    columnWidths[column] = Math.max(columnWidths[column], bound.width);
    rowHeights[row] = Math.max(rowHeights[row], bound.height);
  });

  const columnOffsets = cumulativeOffsets(columnWidths, LAYOUT_COMPONENT_GAP);
  const rowOffsets = cumulativeOffsets(rowHeights, LAYOUT_COMPONENT_GAP);
  const packed = new Map<NodeId, GraphPosition>();

  groups.forEach((group, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const bound = bounds[index];
    const offsetX =
      columnOffsets[column] + (columnWidths[column] - bound.width) / 2;
    const offsetY = rowOffsets[row] + (rowHeights[row] - bound.height) / 2;

    placeGroup(packed, group, bound, offsetX, offsetY);
  });

  return normalizePositions(Object.fromEntries(packed));
}

export function packPositionColumns(
  columns: NodePositionMap[][],
  columnGap: number,
  rowGap: number,
) {
  const visibleColumns = columns.filter((column) => column.length > 0);

  if (visibleColumns.length === 0) {
    return {};
  }

  const columnBounds = visibleColumns.map((column) =>
    column.map(positionBounds),
  );
  const columnWidths = columnBounds.map((bounds) =>
    Math.max(0, ...bounds.map((bound) => bound.width)),
  );
  const columnHeights = columnBounds.map((bounds) =>
    bounds.reduce(
      (height, bound, index) =>
        height + bound.height + (index > 0 ? rowGap : 0),
      0,
    ),
  );
  const columnOffsets = cumulativeOffsets(columnWidths, columnGap);
  const packed = new Map<NodeId, GraphPosition>();

  visibleColumns.forEach((column, columnIndex) => {
    const bounds = columnBounds[columnIndex];
    let nextY = -columnHeights[columnIndex] / 2;

    column.forEach((group, rowIndex) => {
      const bound = bounds[rowIndex];
      const offsetX =
        columnOffsets[columnIndex] +
        (columnWidths[columnIndex] - bound.width) / 2;
      const offsetY = nextY;

      placeGroup(packed, group, bound, offsetX, offsetY);

      nextY += bound.height + rowGap;
    });
  });

  return normalizePositions(Object.fromEntries(packed));
}

function scalePositions(positions: NodePositionMap, scale: number) {
  return Object.fromEntries(
    Object.entries(positions).map(([nodeId, point]) => [
      nodeId,
      {
        x: point.x * scale,
        y: point.y * scale,
      },
    ]),
  ) as NodePositionMap;
}

export function* createNodeClearanceTask(
  positions: NodePositionMap,
  nodes: readonly Pick<GraphNode, "id" | "label">[],
): Generator<void, NodePositionMap> {
  const halfHeight = NODE_SIZE_PX / 2;
  const gap = LAYOUT_NODE_CLEARANCE - NODE_SIZE_PX;
  const required = halfHeight * 2 + gap;
  const halfWidths = new Map(
    nodes.map((node) => [node.id, nodeGeometryWidth(node) / 2]),
  );
  // Use the same indexed inputs for WebAssembly and the pairwise JS fallback.
  const points = Object.values(positions);
  const spans = Object.keys(positions).map((id) =>
    Math.max(0, (halfWidths.get(id) ?? halfHeight) - halfHeight),
  );
  const maxRequired = 2 * Math.max(halfHeight, ...halfWidths.values()) + gap;
  const maxRequiredSquared = maxRequired * maxRequired;
  const accelerated = tryRustNodeClearance(
    points,
    spans,
    required,
    maxRequiredSquared,
  );
  if (accelerated !== null) {
    return accelerated > 1 ? scalePositions(positions, accelerated) : positions;
  }
  let scale = 1;

  for (let i = 0; i < points.length; i += 1) {
    yield;
    const a = points[i]!;

    for (let j = i + 1; j < points.length; j += 1) {
      const b = points[j]!;
      const dy = b.y - a.y;
      if (Math.abs(dy) * scale >= required) continue;
      const dx = b.x - a.x;
      const distanceSquared = dx * dx + dy * dy;

      if (distanceSquared === 0 || distanceSquared > maxRequiredSquared) {
        continue;
      }

      const span = spans[i]! + spans[j]!;
      const distanceAt = (factor: number) =>
        Math.hypot(Math.max(0, Math.abs(dx) * factor - span), dy * factor);
      if (distanceAt(scale) >= required) continue;
      let low = scale,
        high = Math.max(scale, (span + required) / Math.sqrt(distanceSquared));
      for (let step = 0; step < 32; step++) {
        const mid = (low + high) / 2;
        if (distanceAt(mid) < required) low = mid;
        else high = mid;
      }
      scale = high;
    }
  }

  return scale > 1 ? scalePositions(positions, scale) : positions;
}

function placeGroup(
  packed: Map<NodeId, GraphPosition>,
  group: NodePositionMap,
  bound: ReturnType<typeof positionBounds>,
  offsetX: number,
  offsetY: number,
) {
  for (const [nodeId, point] of Object.entries(group)) {
    packed.set(nodeId, {
      x: Math.round(point.x - bound.minX + offsetX),
      y: Math.round(point.y - bound.minY + offsetY),
    });
  }
}

function positionBounds(positions: NodePositionMap) {
  const points = Object.values(positions);

  if (points.length === 0) {
    return { minX: 0, minY: 0, width: 0, height: 0 };
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    minX,
    minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function cumulativeOffsets(sizes: number[], gap: number) {
  let nextOffset = 0;

  return sizes.map((size) => {
    const offset = nextOffset;
    nextOffset += size + gap;
    return offset;
  });
}

function median(values: number[]) {
  if (values.length === 0) return 0;

  const middle = Math.floor(values.length / 2);

  if (values.length % 2 === 1) {
    return values[middle];
  }

  return (values[middle - 1] + values[middle]) / 2;
}

function nearestNodeDistance(positions: NodePositionMap) {
  const points = Object.values(positions);
  let nearest = Number.POSITIVE_INFINITY;

  for (let first = 0; first < points.length; first += 1) {
    const a = points[first]!;
    for (let second = first + 1; second < points.length; second += 1) {
      const b = points[second]!;
      const dx = a.x - b.x;
      if (Math.abs(dx) >= nearest) continue;
      const dy = a.y - b.y;
      if (Math.abs(dy) < nearest)
        nearest = Math.min(nearest, Math.hypot(dx, dy));
    }
  }

  return Number.isFinite(nearest) ? nearest : 0;
}

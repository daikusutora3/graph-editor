import {
  createEdge,
  createEmptyGraphModel,
  createNode,
} from "../core/graph/graph-factory";
import type {
  GraphModel,
  GraphSettings,
  NodeId,
  NodePositionMap,
} from "../core/graph/model";
import type { GraphPosition } from "../core/graph/graph-coordinates";

export function layoutPoint(
  index: number,
  count: number,
  minimumRadius = 170,
): GraphPosition {
  if (count <= 1) return { x: 0, y: 0 };
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  const radius = Math.max(minimumRadius, count * 24);
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
  };
}

export function withNodePositions(
  model: GraphModel,
  positions: NodePositionMap,
): GraphModel {
  return {
    ...model,
    nodes: model.nodes.map((node) => {
      const position = Object.hasOwn(positions, node.id)
        ? positions[node.id]
        : undefined;

      return position ? { ...node, ...position } : node;
    }),
  };
}

export function fixedPositions(
  nodeIds: NodeId[],
  points: readonly GraphPosition[],
): NodePositionMap {
  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      points[index] ?? layoutPoint(index, nodeIds.length),
    ]),
  );
}

export function gridPositions(
  nodeIds: NodeId[],
  columns = Math.ceil(Math.sqrt(nodeIds.length || 1)),
): NodePositionMap {
  const rowGap = 104;
  const columnGap = 128;
  const rowCount = Math.ceil(nodeIds.length / columns);

  return Object.fromEntries(
    nodeIds.map((nodeId, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;

      return [
        nodeId,
        {
          x: (column - (columns - 1) / 2) * columnGap,
          y: (row - (rowCount - 1) / 2) * rowGap,
        },
      ];
    }),
  );
}

export function circlePositions(
  nodeIds: NodeId[],
  minimumRadius = 150,
): NodePositionMap {
  return Object.fromEntries(
    nodeIds.map((nodeId, index) => [
      nodeId,
      layoutPoint(index, nodeIds.length, minimumRadius),
    ]),
  );
}

export function binaryTreePositions(nodeIds: NodeId[]): NodePositionMap {
  const positions = new Map<NodeId, GraphPosition>();
  const levelGap = 112;
  const leafGap = 112;

  nodeIds.forEach((nodeId, index) => {
    const level = Math.floor(Math.log2(index + 1));
    const firstIndex = 2 ** level - 1;
    const positionInLevel = index - firstIndex;
    const levelSize = Math.min(2 ** level, nodeIds.length - firstIndex);

    positions.set(nodeId, {
      x:
        (positionInLevel - (levelSize - 1) / 2) *
        leafGap *
        2 ** Math.max(0, 2 - level),
      y: (level - 1) * levelGap,
    });
  });

  return Object.fromEntries(positions);
}

export function addSampleNode(
  model: GraphModel,
  id: NodeId,
  options: { x?: number; y?: number; label?: string } = {},
): NodeId {
  const order = model.nodes.length;
  model.nodes.push(
    createNode({
      id,
      label: options.label ?? String(order + model.settings.indexBase),
      order,
      x: options.x,
      y: options.y,
    }),
  );
  return id;
}

export function addNodes(model: GraphModel, count: number): NodeId[] {
  return Array.from({ length: count }, (_, index) =>
    addSampleNode(model, `n${index}`),
  );
}

export function addSampleEdge(
  model: GraphModel,
  source: NodeId,
  target: NodeId,
  weight = 1,
): void {
  model.edges.push(
    createEdge({
      id: `e${model.edges.length}`,
      source,
      target,
      weight: model.settings.weighted ? String(weight) : undefined,
    }),
  );
}

export function createPathGraph(
  nodeCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, nodeCount);
  for (let index = 0; index < ids.length - 1; index += 1) {
    addSampleEdge(model, ids[index], ids[index + 1]);
  }
  return model;
}

export function createCycleGraph(
  nodeCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createPathGraph(nodeCount, settings);
  if (model.nodes.length >= 2) {
    addSampleEdge(
      model,
      model.nodes[model.nodes.length - 1].id,
      model.nodes[0].id,
    );
  }
  return model;
}

export function createTreeGraph(
  nodeCount: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const ids = addNodes(model, nodeCount);
  for (let index = 1; index < ids.length; index += 1) {
    addSampleEdge(model, ids[Math.floor((index - 1) / 2)], ids[index]);
  }
  return model;
}

export function createGridGraph(
  rows: number,
  columns: number,
  settings: Partial<GraphSettings>,
): GraphModel {
  const model = createEmptyGraphModel(settings);
  const id = (row: number, column: number) => `n${row}-${column}`;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const source = addSampleNode(model, id(row, column));
      if (column + 1 < columns)
        addSampleEdge(model, source, id(row, column + 1));
      if (row + 1 < rows) addSampleEdge(model, source, id(row + 1, column));
    }
  }

  return model;
}

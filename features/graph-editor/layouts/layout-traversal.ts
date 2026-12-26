import type { GraphModel, NodeId } from "../core/graph/model";
import {
  connectedComponents,
  graphAdjacency,
  orderedNodeIds,
  orderIndex,
  prioritizeRoot,
} from "../core/graph/graph-analysis";
import {
  circleRadiusForSpacing,
  LAYOUT_NODE_CLEARANCE,
  normalizePositions,
  packPositionGroups,
} from "./layout-geometry";
import { groupByRank, positionColumns } from "./layout-layered";

// Discover each child once. Node order breaks ties between neighbors, so
// moving an edge in the input does not change the chosen parent.
function visitBreadthFirst(
  root: NodeId,
  adjacency: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  order: ReadonlyMap<NodeId, number>,
  visited: Set<NodeId>,
  visit: (nodeId: NodeId, depth: number, parent: NodeId | null) => void,
) {
  const queue = [{ nodeId: root, depth: 0 }];
  visited.add(root);
  visit(root, 0, null);
  for (let head = 0; head < queue.length; head++) {
    const { nodeId, depth } = queue[head]!;
    const neighbors = [...(adjacency.get(nodeId) ?? [])].sort(
      (a, b) => order.get(a)! - order.get(b)!,
    );
    for (const neighbor of neighbors) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      visit(neighbor, depth + 1, nodeId);
      queue.push({ nodeId: neighbor, depth: depth + 1 });
    }
  }
}

export function layoutBfs(model: GraphModel, rootNodeId?: NodeId) {
  const nodeIds = orderedNodeIds(model);
  const adjacency = graphAdjacency(model, model.settings.directed);
  const order = orderIndex(nodeIds);
  const visited = new Set<NodeId>();
  const rank = new Map<NodeId, number>();
  let componentOffset = 0;
  const starts = prioritizeRoot(nodeIds, rootNodeId);

  for (const start of starts) {
    if (visited.has(start)) continue;

    let componentMaxRank = componentOffset;
    visitBreadthFirst(start, adjacency, order, visited, (nodeId, depth) => {
      const nodeRank = componentOffset + depth;
      rank.set(nodeId, nodeRank);
      componentMaxRank = Math.max(componentMaxRank, nodeRank);
    });
    componentOffset = componentMaxRank + 2;
  }

  return positionColumns(groupByRank(nodeIds, rank), 150, 92);
}

export function layoutTree(model: GraphModel, rootNodeId?: NodeId) {
  const nodeIds = orderedNodeIds(model);
  const adjacency = graphAdjacency(model, false);
  const components = connectedComponents(model, adjacency);
  const order = orderIndex(nodeIds);
  const positions = new Map<NodeId, { x: number; y: number }>();
  const leafGap = 112;
  const depthGap = 112;
  let nextComponentX = 0;

  for (const component of components) {
    const root =
      rootNodeId && component.includes(rootNodeId) ? rootNodeId : component[0]!;
    const children = new Map<NodeId, NodeId[]>(
      component.map((nodeId) => [nodeId, []]),
    );
    visitBreadthFirst(
      root,
      adjacency,
      order,
      new Set(),
      (nodeId, _depth, parent) => {
        if (parent !== null) children.get(parent)!.push(nodeId);
      },
    );

    let leafCursor = 0;
    const local = new Map<NodeId, { x: number; y: number }>();

    const place = (nodeId: NodeId, depth: number): number => {
      const childIds = children.get(nodeId) ?? [];

      if (childIds.length === 0) {
        const x = leafCursor * leafGap;
        leafCursor += 1;
        local.set(nodeId, { x, y: depth * depthGap });
        return x;
      }

      const childXs = childIds.map((childId) => place(childId, depth + 1));
      const x = childXs.reduce((sum, value) => sum + value, 0) / childXs.length;
      local.set(nodeId, { x, y: depth * depthGap });
      return x;
    };

    place(root, 0);

    const localEntries = [...local.entries()];
    const minX = Math.min(...localEntries.map(([, point]) => point.x));
    const maxX = Math.max(...localEntries.map(([, point]) => point.x));
    const componentWidth = Math.max(leafGap, maxX - minX);

    for (const [nodeId, point] of localEntries) {
      positions.set(nodeId, {
        x: Math.round(point.x - minX + nextComponentX),
        y: Math.round(point.y),
      });
    }

    nextComponentX += componentWidth + 180;
  }

  return normalizePositions(Object.fromEntries(positions));
}

export function layoutRadial(model: GraphModel, rootNodeId?: NodeId) {
  const nodeIds = orderedNodeIds(model);
  const adjacency = graphAdjacency(model, false);
  const order = orderIndex(nodeIds);
  const visited = new Set<NodeId>();
  const groups: Array<Record<NodeId, { x: number; y: number }>> = [];
  const starts = prioritizeRoot(nodeIds, rootNodeId);

  for (const root of starts) {
    if (visited.has(root)) continue;

    const levels: NodeId[][] = [];
    visitBreadthFirst(root, adjacency, order, visited, (nodeId, depth) => {
      levels[depth] ??= [];
      levels[depth].push(nodeId);
    });

    const positions = new Map<NodeId, { x: number; y: number }>();

    let previousRadius = 0;

    levels.forEach((level, depth) => {
      if (depth === 0) {
        positions.set(level[0], { x: 0, y: 0 });
        return;
      }

      const radius = Math.max(
        96 + depth * 92,
        previousRadius + LAYOUT_NODE_CLEARANCE,
        circleRadiusForSpacing(level.length),
      );
      previousRadius = radius;

      level.forEach((nodeId, index) => {
        const angle = (Math.PI * 2 * index) / level.length - Math.PI / 2;
        positions.set(nodeId, {
          x: Math.round(Math.cos(angle) * radius),
          y: Math.round(Math.sin(angle) * radius),
        });
      });
    });

    groups.push(Object.fromEntries(positions));
  }

  return packPositionGroups(groups);
}

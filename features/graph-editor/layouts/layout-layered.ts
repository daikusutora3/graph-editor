import type { GraphPosition } from "../core/graph/graph-coordinates";
import type { GraphModel, NodeId, NodePositionMap } from "../core/graph/model";
import {
  bipartiteColoring,
  connectedComponents,
  indexComponents,
  graphAdjacency,
  orderedNodeIds,
  orderIndex,
  stronglyConnectedComponents,
  visitTopologicalEdges,
} from "../core/graph/graph-analysis";
import {
  layoutCircle,
  LAYOUT_COMPONENT_GAP,
  LAYOUT_NODE_CLEARANCE,
  packPositionColumns,
  packPositionGroups,
} from "./layout-geometry";
import { layoutGrid } from "./layout-basic";

// Longest paths determine the horizontal layers for DAGs and condensed SCCs.
function topologicalRanks<T>(outgoing: ReadonlyMap<T, ReadonlySet<T>>) {
  const rank = new Map<T, number>();
  for (const id of outgoing.keys()) rank.set(id, 0);
  const pending = visitTopologicalEdges(outgoing, (current, next) => {
    rank.set(next, Math.max(rank.get(next)!, rank.get(current)! + 1));
  });
  return { rank, pending };
}

function layoutComponents(model: GraphModel) {
  return packPositionGroups(
    connectedComponents(model).map((component) =>
      component.length <= 4
        ? layoutCircle(component, 70)
        : layoutGrid(component),
    ),
  );
}

export function layoutScc(model: GraphModel) {
  if (!model.settings.directed) {
    return layoutComponents(model);
  }

  const components = stronglyConnectedComponents(model);
  const componentIndexByNode = indexComponents(components);
  const order = orderIndex(orderedNodeIds(model));
  const outgoing = new Map<number, Set<number>>(
    components.map((_, index) => [index, new Set<number>()]),
  );
  for (const edge of model.edges) {
    const sourceIndex = componentIndexByNode.get(edge.source);
    const targetIndex = componentIndexByNode.get(edge.target);
    if (sourceIndex === undefined || targetIndex === undefined) continue;
    if (sourceIndex === targetIndex) continue;

    outgoing.get(sourceIndex)!.add(targetIndex);
  }

  const { rank } = topologicalRanks(outgoing);
  const columns = groupByRank([...outgoing.keys()], rank);
  const componentLayouts = components.map((component) =>
    layoutCircle(
      [...component].sort((a, b) => order.get(a)! - order.get(b)!),
      component.length <= 1 ? 0 : Math.max(44, component.length * 18),
    ),
  );
  return packPositionColumns(
    columns.map((column) =>
      column.map((componentIndex) => componentLayouts[componentIndex]),
    ),
    180,
    LAYOUT_COMPONENT_GAP,
  );
}

export function layoutBipartite(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  const order = orderIndex(nodeIds);
  const adjacency = graphAdjacency(model, false);
  const color = bipartiteColoring(model, adjacency);

  if (!color) {
    return currentPositions(model);
  }

  const componentLayouts = connectedComponents(model, adjacency).map(
    (component) => {
      const ordered = [...component].sort(
        (a, b) => order.get(a)! - order.get(b)!,
      );
      const left = ordered.filter((nodeId) => color.get(nodeId) === 0);
      const right = ordered.filter((nodeId) => color.get(nodeId) === 1);

      return positionColumns([left, right], 180, 92);
    },
  );

  return packPositionColumns([componentLayouts], 180, LAYOUT_COMPONENT_GAP);
}

export function layoutDag(model: GraphModel) {
  const nodeIds = orderedNodeIds(model);
  const order = orderIndex(nodeIds);
  const adjacency = graphAdjacency(model, true);
  const reverse = new Map<NodeId, Set<NodeId>>(
    nodeIds.map((nodeId) => [nodeId, new Set<NodeId>()]),
  );
  for (const [source, targets] of adjacency) {
    // The layout ignores loops, even though they disqualify a graph as a DAG.
    targets.delete(source);
    for (const target of targets) reverse.get(target)!.add(source);
  }

  const { rank, pending } = topologicalRanks(adjacency);
  const fallbackStart = Math.max(0, ...rank.values()) + 1;
  let fallbackIndex = 0;

  for (const nodeId of nodeIds) {
    if (!pending.has(nodeId)) continue;
    rank.set(nodeId, fallbackStart + Math.floor(fallbackIndex / 4));
    fallbackIndex += 1;
  }

  const columns = orderLayerColumns(
    groupByRank(nodeIds, rank),
    adjacency,
    reverse,
    order,
  );

  return positionColumns(columns, 150, 92);
}

function currentPositions(model: GraphModel) {
  return Object.fromEntries(
    model.nodes.map((node) => [node.id, { x: node.x, y: node.y }]),
  ) as NodePositionMap;
}

export function groupByRank<T>(nodeIds: T[], rank: Map<T, number>) {
  const maxRank = Math.max(0, ...rank.values());
  const columns = Array.from({ length: maxRank + 1 }, (): T[] => []);

  for (const nodeId of nodeIds) {
    columns[rank.get(nodeId) ?? 0].push(nodeId);
  }

  return columns.filter((column) => column.length > 0);
}

export function positionColumns(
  columns: NodeId[][],
  columnGap: number,
  rowGap: number,
) {
  const effectiveRowGap = Math.max(rowGap, LAYOUT_NODE_CLEARANCE);
  const visibleColumns = columns.filter((column) => column.length > 0);
  const positions = new Map<NodeId, GraphPosition>();

  visibleColumns.forEach((column, columnIndex) => {
    const x = (columnIndex - (visibleColumns.length - 1) / 2) * columnGap;

    column.forEach((nodeId, rowIndex) => {
      positions.set(nodeId, {
        x,
        y: (rowIndex - (column.length - 1) / 2) * effectiveRowGap,
      });
    });
  });

  return Object.fromEntries(positions);
}

function orderLayerColumns(
  columns: NodeId[][],
  outgoing: Map<NodeId, Set<NodeId>>,
  incoming: Map<NodeId, Set<NodeId>>,
  order: Map<NodeId, number>,
) {
  const result = columns.map((column) => [...column]);

  for (let sweep = 0; sweep < 2; sweep += 1) {
    for (let columnIndex = 1; columnIndex < result.length; columnIndex += 1) {
      result[columnIndex] = sortLayerByBarycenter(
        result[columnIndex],
        result[columnIndex - 1],
        incoming,
        order,
      );
    }

    for (
      let columnIndex = result.length - 2;
      columnIndex >= 0;
      columnIndex -= 1
    ) {
      result[columnIndex] = sortLayerByBarycenter(
        result[columnIndex],
        result[columnIndex + 1],
        outgoing,
        order,
      );
    }
  }

  return result;
}

export function sortLayerByBarycenter(
  layer: NodeId[],
  reference: NodeId[],
  related: Map<NodeId, Set<NodeId>>,
  order: Map<NodeId, number>,
) {
  if (layer.length < 2) return [...layer];

  const referenceOrder = orderIndex(reference);
  const scores = new Map<NodeId, number>();
  for (const nodeId of layer) {
    let sum = 0;
    let count = 0;
    for (const neighbor of related.get(nodeId) ?? []) {
      const index = referenceOrder.get(neighbor);
      if (index === undefined) continue;
      sum += index;
      count += 1;
    }
    scores.set(nodeId, count === 0 ? (order.get(nodeId) ?? 0) : sum / count);
  }

  return [...layer].sort((a, b) => {
    const byScore = scores.get(a)! - scores.get(b)!;
    return byScore === 0 ? order.get(a)! - order.get(b)! : byScore;
  });
}

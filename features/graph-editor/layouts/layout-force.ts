import { tryRustForceLayout } from "../compute/wasm-layouts";
import { stableHypot } from "../compute/numeric";
import type { GraphModel, NodeId } from "../core/graph/model";
import {
  connectedComponents,
  orderedNodeIds,
  orderIndex,
} from "../core/graph/graph-analysis";
import {
  layoutCircle,
  layoutCircleRadius,
  LAYOUT_CIRCLE_MIN_RADIUS,
  normalizeForcePositions,
  packPositionGroups,
  pseudoRandom,
} from "./layout-geometry";

const LAYOUT_TARGET_EDGE_LENGTH = 124;
export const FORCE_LAYOUT_NODE_LIMIT = 300;

export function layoutForce(model: GraphModel) {
  const task = createForceLayoutTask(model);
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

export function* createForceLayoutTask(
  model: GraphModel,
): Generator<void, Record<NodeId, { x: number; y: number }>> {
  const nodeIds = orderedNodeIds(model);
  if (nodeIds.length <= 1) return layoutCircle(nodeIds, 0);

  const nodeIdSet = new Set(nodeIds);
  const validEdges = model.edges
    .filter(
      (edge) =>
        nodeIdSet.has(edge.source) &&
        nodeIdSet.has(edge.target) &&
        edge.source !== edge.target,
    )
    .map((edge) => [edge.source, edge.target] as const);

  if (validEdges.length === 0) {
    return layoutCircle(nodeIds, LAYOUT_CIRCLE_MIN_RADIUS);
  }

  const components = connectedComponents(model);

  if (components.length > 1) {
    const edgesByComponent = components.map(
      () => [] as Array<readonly [NodeId, NodeId]>,
    );
    const componentByNode = new Map<NodeId, number>();
    components.forEach((component, index) => {
      for (const nodeId of component) componentByNode.set(nodeId, index);
    });

    for (const edge of validEdges) {
      edgesByComponent[componentByNode.get(edge[0])!]!.push(edge);
    }
    const groups: Array<Record<NodeId, { x: number; y: number }>> = [];
    for (const [index, component] of components.entries()) {
      yield;
      const componentEdges = edgesByComponent[index]!;

      groups.push(
        componentEdges.length === 0
          ? layoutCircle(component, 0)
          : yield* createForceComponentTask(component, componentEdges),
      );
    }
    return packPositionGroups(groups);
  }

  return yield* createForceComponentTask(nodeIds, validEdges);
}

export function* createForceComponentTask(
  nodeIds: NodeId[],
  edges: ReadonlyArray<readonly [NodeId, NodeId]>,
): Generator<void, Record<NodeId, { x: number; y: number }>> {
  const seedPositions = layoutCircle(
    nodeIds,
    layoutCircleRadius(nodeIds.length),
  );
  const positions = nodeIds.map((nodeId, nodeIndex) => {
    const seeded = seedPositions[nodeId];
    return {
      x: seeded.x + (pseudoRandom(nodeIndex + 17) - 0.5) * 24,
      y: seeded.y + (pseudoRandom(nodeIndex + 53) - 0.5) * 24,
    };
  });
  const indexById = orderIndex(nodeIds);
  const indexedEdges = edges.map(
    ([source, target]) =>
      [indexById.get(source)!, indexById.get(target)!] as const,
  );
  const ideal = LAYOUT_TARGET_EDGE_LENGTH;
  const accelerated = tryRustForceLayout(
    positions,
    indexedEdges,
    nodeIds.map((_, index) => pseudoRandom(index + 1) - 0.5),
    ideal,
  );
  if (accelerated) {
    return normalizeForcePositions(
      Object.fromEntries(
        nodeIds.map((nodeId, index) => [
          nodeId,
          { x: accelerated[index * 2]!, y: accelerated[index * 2 + 1]! },
        ]),
      ),
      edges,
      ideal,
    );
  }
  let temperature = ideal * 0.8;

  for (let iteration = 0; iteration < 180; iteration += 1) {
    const displacement = nodeIds.map(() => ({ x: 0, y: 0 }));

    for (let first = 0; first < nodeIds.length; first += 1) {
      yield;
      for (let second = first + 1; second < nodeIds.length; second += 1) {
        const firstPosition = positions[first]!;
        const secondPosition = positions[second]!;
        let dx = firstPosition.x - secondPosition.x;
        let dy = firstPosition.y - secondPosition.y;
        let distance = stableHypot(dx, dy);

        if (distance < 0.01) {
          dx = pseudoRandom(first + 1) - 0.5;
          dy = pseudoRandom(second + 1) - 0.5;
          distance = stableHypot(dx, dy) || 1;
        }

        const force = (ideal * ideal) / distance;
        const offsetX = (dx / distance) * force;
        const offsetY = (dy / distance) * force;

        displacement[first]!.x += offsetX;
        displacement[first]!.y += offsetY;
        displacement[second]!.x -= offsetX;
        displacement[second]!.y -= offsetY;
      }
    }

    for (const [index, [source, target]] of indexedEdges.entries()) {
      if (index % 64 === 0) yield;
      const sourcePosition = positions[source]!;
      const targetPosition = positions[target]!;
      const dx = sourcePosition.x - targetPosition.x;
      const dy = sourcePosition.y - targetPosition.y;
      const distance = Math.max(0.01, stableHypot(dx, dy));
      const force = (distance * distance) / ideal;
      const offsetX = (dx / distance) * force;
      const offsetY = (dy / distance) * force;

      displacement[source]!.x -= offsetX;
      displacement[source]!.y -= offsetY;
      displacement[target]!.x += offsetX;
      displacement[target]!.y += offsetY;
    }

    for (let index = 0; index < nodeIds.length; index++) {
      const point = positions[index]!;
      const delta = displacement[index]!;
      const length = Math.max(0.01, stableHypot(delta.x, delta.y));
      const step = Math.min(length, temperature);

      positions[index] = {
        x: point.x + (delta.x / length) * step,
        y: point.y + (delta.y / length) * step,
      };
    }

    temperature *= 0.965;
  }

  return normalizeForcePositions(
    Object.fromEntries(
      nodeIds.map((nodeId, index) => [nodeId, positions[index]!]),
    ),
    edges,
    LAYOUT_TARGET_EDGE_LENGTH,
  );
}

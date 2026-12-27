import { indexedNode } from "./indexed-graph";
import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import type {
  GraphModel,
  GraphNode,
  NodePositionMap,
} from "../../features/graph-editor/core/graph/model";
import {
  NODE_SIZE_PX,
  nodeGeometryWidth,
} from "../../features/graph-editor/core/graph/node-size";
import { OVERLAP_GAP_PX } from "../../features/graph-editor/layouts/resolve-node-overlaps";

// Check every pair of horizontal spines, independently of the solver's sweep.
export function countOverlappingPairs(
  graph: GraphModel,
  positions: NodePositionMap,
) {
  const spines = graph.nodes.map((node) => {
    const { x, y } = positions[node.id]!;
    const width = nodeGeometryWidth(
      graph.settings.showNodeLabels ? node : { ...node, label: "" },
    );
    const halfSpan = Math.max(0, width - NODE_SIZE_PX) / 2;
    return { left: x - halfSpan, right: x + halfSpan, y };
  });
  const minimum = NODE_SIZE_PX + OVERLAP_GAP_PX - 0.00001;
  let count = 0;
  for (const [index, a] of spines.entries()) {
    for (let j = index + 1; j < spines.length; j++) {
      const b = spines[j]!;
      const gap = Math.max(0, a.left - b.right, b.left - a.right);
      if (Math.hypot(gap, a.y - b.y) < minimum) count++;
    }
  }
  return count;
}

export function overlapGraph(
  nodes: Array<GraphNode & { measuredWidth?: number }>,
  settings: Partial<GraphModel["settings"]> = {},
): GraphModel {
  return { ...createEmptyGraphModel(settings), nodes };
}

const coincidentNodes = Array.from({ length: 12 }, (_, index) =>
  indexedNode(index, 0, 0),
);
const pillNodes = Array.from({ length: 12 }, (_, index) =>
  indexedNode(
    index,
    (index % 4) * 80,
    Math.floor(index / 4) * 30,
    "長いラベル",
  ),
);
const fractionalNodes = Array.from({ length: 18 }, (_, index) => ({
  ...indexedNode(
    index,
    (index % 6) * 31.23456789,
    (Math.floor(index / 6) - 1) * 28.987654321,
    "pill",
  ),
  measuredWidth: 70.123456789 + index * 4.987654321,
}));
const orderTies = Array.from({ length: 10 }, (_, index) => ({
  ...indexedNode(index, (index % 3) * 35, Math.floor(index / 3) * 25),
  order: Math.floor(index / 2),
}));

export const overlapVerificationFixtures: ReadonlyArray<
  readonly [string, GraphModel]
> = [
  ["empty", overlapGraph([])],
  ["single", overlapGraph([indexedNode(0, -12.34, 56.78)])],
  [
    "separated",
    overlapGraph(
      Array.from({ length: 40 }, (_, index) =>
        indexedNode(index, (index % 8) * 128, Math.floor(index / 8) * 104),
      ),
    ),
  ],
  ["coincident", overlapGraph(coincidentNodes)],
  ["coincident grid", overlapGraph(coincidentNodes, { snapToGrid: true })],
  ["wide labels", overlapGraph(pillNodes)],
  ["wide labels grid", overlapGraph(pillNodes, { snapToGrid: true })],
  ["hidden labels", overlapGraph(pillNodes, { showNodeLabels: false })],
  ["fractional widths", overlapGraph(fractionalNodes)],
  ["fractional widths shuffled", overlapGraph([...fractionalNodes].reverse())],
  ["order ties", overlapGraph(orderTies)],
  ["order ties shuffled", overlapGraph([...orderTies].reverse())],
  ...[60, 59.999995, 59.999985].map(
    (distance) =>
      [
        `vertical boundary ${distance}`,
        overlapGraph([
          indexedNode(0, -0.25, distance / 2),
          indexedNode(1, -0.25, -distance / 2),
        ]),
      ] as const,
  ),
  ...[60, 59.999995, 59.999985].map(
    (distance) =>
      [
        `diagonal boundary ${distance}`,
        overlapGraph([
          indexedNode(0, distance * 0.6, distance * 0.8),
          indexedNode(1, 0, 0),
        ]),
      ] as const,
  ),
];

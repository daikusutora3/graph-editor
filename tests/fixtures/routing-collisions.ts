import type {
  GraphEdge,
  GraphNode,
} from "../../features/graph-editor/core/graph/model";
import type { EdgeCurveGeometry } from "../../features/graph-editor/core/layout/edge-route-geometry";

export function projectionChord(x: number, y: number) {
  const source: GraphNode = { id: "source", order: 0, label: "", x: 0, y: 0 };
  const target: GraphNode = { id: "target", order: 1, label: "", x, y };
  const edge: GraphEdge = { id: "edge", source: source.id, target: target.id };
  return { source, target, edge };
}

type Obstacle = GraphNode & { measuredWidth?: number };

// Both kernels receive endpoints as the first two rows of the node buffer.
export function obstacleNodes(
  count: number,
  source: GraphNode,
  target: GraphNode,
  obstacle: (index: number) => Omit<Obstacle, "id" | "order">,
  idPrefix = "n",
): Obstacle[] {
  return [
    source,
    target,
    ...Array.from({ length: count - 2 }, (_, index) => ({
      id: `${idPrefix}${index}`,
      order: index + 2,
      ...obstacle(index),
    })),
  ];
}

export function collisionFixture(
  count: number,
  controls: number,
  dense: boolean,
) {
  const source: GraphNode = { id: "s", order: 0, label: "s", x: -400, y: 0 };
  const target: GraphNode = { id: "t", order: 1, label: "t", x: 400, y: 0 };
  const edge: GraphEdge = { id: "e", source: source.id, target: target.id };
  const nodes = obstacleNodes(count, source, target, (index) => ({
    label: index % 3 ? "1" : "wide label",
    x: dense ? ((index * 73) % 641) - 320 + 0.173 : 10000 + index * 53,
    y: dense ? ((index * 47) % 221) - 110 + 0.319 : 10000 + index * 41,
    measuredWidth: index % 3 ? 48 : 112,
  }));
  const curve: EdgeCurveGeometry =
    controls === 0
      ? { controlPointDistancesPx: [0], controlPointWeights: [0.5] }
      : controls === 1
        ? { controlPointDistancesPx: [96], controlPointWeights: [0.5] }
        : {
            controlPointDistancesPx: [96, -96, 96],
            controlPointWeights: [0.25, 0.5, 0.75],
          };
  return { source, target, edge, nodes, curve };
}

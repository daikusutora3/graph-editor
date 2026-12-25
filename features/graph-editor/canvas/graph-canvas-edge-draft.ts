import { canUseEdgeEndpoints } from "../core/graph/edge-constraints";
import type { GraphModel, NodeId } from "../core/graph/model";
import { pillExtentTowards } from "../core/graph/node-size";
import {
  nodeHitAreaSize,
  type NodeHitbox,
} from "../adapters/cytoscape/graph-canvas-hitboxes";

import type { RenderedPoint } from "./graph-canvas-types";

export function isEdgeCandidateBlocked(
  graph: GraphModel,
  sourceNodeId: NodeId,
  targetNodeId: NodeId,
): boolean {
  return (
    (sourceNodeId === targetNodeId && !graph.settings.allowSelfLoops) ||
    (!graph.settings.allowMultiEdges &&
      !canUseEdgeEndpoints(graph, sourceNodeId, targetNodeId))
  );
}

/**
 * The dashed line of an edge being drawn: from the ring around its source to
 * the pointer, or to the ring around the vertex under the pointer. Null while
 * the rings touch.
 */
export function edgeDraftSegment(
  source: NodeHitbox,
  end: RenderedPoint,
  target?: NodeHitbox | null,
) {
  const dx = end.x - source.x;
  const dy = end.y - source.y;
  const length = Math.hypot(dx, dy);
  const reach = (node: NodeHitbox) => {
    const { width, height } = nodeHitAreaSize(node, "connect");
    return pillExtentTowards(width / 2, height / 2, dx, dy);
  };
  const from = reach(source);
  const to = length - (target ? reach(target) : 0);

  if (to <= from) return null;

  const at = (distance: number) => ({
    x: source.x + (dx / length) * distance,
    y: source.y + (dy / length) * distance,
  });
  return { source: at(from), target: at(to) };
}

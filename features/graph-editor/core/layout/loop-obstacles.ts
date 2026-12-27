import { scoreRustLoopObstacles } from "../../compute/wasm-routing";
import type { GraphNode } from "../graph/model";
import { nodeGeometryHeight, nodeGeometryWidth } from "../graph/node-size";
import type { EdgeCurvePoint } from "./edge-route-geometry";
import type { RoutingWork } from "./edge-routing-shared";
import { loopHitsNode, loopSampleBounds } from "./loop-geometry";

const CLEARANCE = 30;
const BATCH = 32;
export type LoopObstacles = ReturnType<typeof createLoopObstacles>;

/** Reuse equal-size horizontal runs across the directions tried at one node. */
function obstacleRows(nodes: GraphNode[]) {
  let row: {
    x1: number;
    x2: number;
    y: number;
    height: number;
    span: number;
    end: number;
  };
  return nodes.map((node, index) => {
    const height = nodeGeometryHeight(node);
    const span = Math.max(0, (nodeGeometryWidth(node) - height) / 2);
    if (row && row.y === node.y && row.height === height && row.span === span) {
      row.x1 = Math.min(row.x1, node.x);
      row.x2 = Math.max(row.x2, node.x);
      row.end++;
    } else {
      row = { x1: node.x, x2: node.x, y: node.y, height, span, end: index + 1 };
    }
    return row;
  });
}

export function createLoopObstacles(nodes: GraphNode[], work: RoutingWork) {
  if (!nodes.length) return null;
  if (!work.stableNodes)
    return (samples: EdgeCurvePoint[]) => mutableHits(nodes, samples, work);

  const rows = nodes.length >= 8 ? obstacleRows(nodes) : null;
  return function* (samples: EdgeCurvePoint[]) {
    const bounds = rows ? loopSampleBounds(samples) : undefined;
    let hits = 0;
    for (let index = 0; index < nodes.length;) {
      yield;
      // Preserve the original checkpoints even when a synchronous draft
      // ends partway through a batch. Charge every point, including misses.
      let end = Math.min(nodes.length, index + BATCH - (index % BATCH));
      if (work.yieldAt !== undefined)
        end = Math.min(
          end,
          index +
            Math.max(
              1,
              Math.ceil((work.yieldAt - work.units) / samples.length),
            ),
        );
      work.units += (end - index) * samples.length;
      while (index < end) {
        const node = nodes[index]!;
        const row = rows?.[index];
        // Coincident nodes are identical obstacles. A horizontal run also
        // shares one hit test if every sample lies over every pill's spine.
        const shared =
          row &&
          (row.x1 === row.x2 ||
            (bounds &&
              bounds.x2 - row.x1 <= row.span &&
              row.x2 - bounds.x1 <= row.span));
        const next = shared ? Math.min(row.end, end) : index + 1;
        if (loopHitsNode(samples, node, CLEARANCE, bounds))
          hits += next - index;
        index = next;
      }
    }
    return hits;
  };
}

// Mutable inputs keep the original per-obstacle yield and Wasm snapshot.
function* mutableHits(
  nodes: GraphNode[],
  samples: EdgeCurvePoint[],
  work: RoutingWork,
) {
  yield;
  const scores = scoreRustLoopObstacles(
    nodes,
    samples,
    CLEARANCE,
    { x1: -Infinity, y1: -Infinity, x2: Infinity, y2: Infinity },
    true,
  );
  let hits = 0;
  for (let index = 0; index < nodes.length; index++) {
    if (index > 0) yield;
    if (scores) {
      work.units += scores[index * 3 + 1]!;
      hits += scores[index * 3 + 2]!;
    } else {
      work.units += samples.length;
      if (loopHitsNode(samples, nodes[index]!, CLEARANCE)) hits++;
    }
  }
  return hits;
}

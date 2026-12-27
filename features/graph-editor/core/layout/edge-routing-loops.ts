import {
  type ResolvedEdgeRoutingOptions,
  edgeHasVisibleLabel,
  edgeLabelSize,
} from "./edge-routing-shared";
import type { GraphNode, GraphEdge, EdgeId } from "../graph/model";
import {
  nodeGeometryWidth,
  nodeGeometryHeight,
  NODE_SIZE_PX,
} from "../graph/node-size";
import {
  hasLoopOverride,
  normalizeEdgeRoutingOverride,
} from "../graph/edge-routing-overrides";
import {
  createLoopDirectionTask,
  loopDirectionCandidates,
} from "./loop-direction";
import {
  type LoopPlacement,
  type LoopExtent,
  createLoopExtent,
  loopLabelPoint,
  labelTouchesSource,
} from "./loop-geometry";
import { createLoopObstacles } from "./loop-obstacles";
import { sizeLoopPlacements, scoreLoopLayout } from "./loop-scoring";

export function* createLoopGroupRoutingTask(
  source: GraphNode,
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: ResolvedEdgeRoutingOptions,
  provisional = false,
): Generator<void, Map<EdgeId, LoopPlacement>> {
  const fixed = new Map<EdgeId, LoopPlacement>();
  const automatic: GraphEdge[] = [];
  const fixedEdges: GraphEdge[] = [];
  for (const edge of edges) {
    const override = normalizeEdgeRoutingOverride(edge.routing);
    if (override && hasLoopOverride(override)) {
      fixedEdges.push(edge);
      fixed.set(edge.id, {
        loopDirectionDeg: override.loopDirectionDeg ?? options.loopDirectionDeg,
        loopSweepDeg: override.loopSweepDeg ?? options.loopSweepDeg,
      });
    } else automatic.push(edge);
  }
  if (!automatic.length) return fixed;
  if (
    edges.length === 1 &&
    nodeGeometryWidth(source) <= nodeGeometryHeight(source) &&
    nodeGeometryHeight(source) === NODE_SIZE_PX
  ) {
    const direction = provisional
      ? options.loopDirectionDeg
      : yield* createLoopDirectionTask(source, nodes, options);
    const route = {
      loopDirectionDeg: direction,
      loopSweepDeg: options.loopSweepDeg,
    };
    if (
      provisional ||
      !edgeHasVisibleLabel(automatic[0]!) ||
      !labelTouchesSource(
        source,
        loopLabelPoint(source, route),
        edgeLabelSize(automatic[0]!, options.work),
      )
    )
      return new Map([[automatic[0]!.id, route]]);
  }
  const sorted = automatic.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  let extent: LoopExtent | undefined;
  const nearby: GraphNode[] = [];
  if (options.avoidNodes && !provisional) {
    for (const [index, node] of nodes.entries()) {
      if (index % 64 === 0) yield;
      options.work.units++;
      if (
        node.id !== source.id &&
        Math.abs(node.x - source.x) <= 252 + nodeGeometryWidth(node) / 2 + 30 &&
        Math.abs(node.y - source.y) <= 258 + nodeGeometryHeight(node) / 2
      )
        nearby.push(node);
    }
  }
  const obstacles = createLoopObstacles(nearby, options.work);
  let best = new Map<EdgeId, LoopPlacement>();
  let bestScore = Infinity;

  const candidates =
    provisional || fixed.size
      ? [options.loopDirectionDeg]
      : loopDirectionCandidates(options);
  for (const direction of candidates) {
    yield;
    const layout = allocateLoopSectors(sorted, fixed, options, direction);
    if (provisional) return layout;
    extent ??= createLoopExtent();
    yield* sizeLoopPlacements(
      source,
      sorted,
      fixedEdges,
      layout,
      options,
      extent,
    );
    const score = yield* scoreLoopLayout(
      source,
      edges,
      layout,
      obstacles,
      options,
      extent,
    );
    if (score < bestScore) {
      bestScore = score;
      best = layout;
    }
  }
  return best;
}

function allocateLoopSectors(
  automatic: GraphEdge[],
  fixed: Map<EdgeId, LoopPlacement>,
  options: ResolvedEdgeRoutingOptions,
  direction: number,
) {
  const layout = new Map(fixed);
  if (!fixed.size) {
    const spacing = 360 / automatic.length;
    const sweep =
      automatic.length === 1
        ? options.loopSweepDeg
        : Math.max(10, Math.min(options.loopSweepDeg, spacing - 10));
    for (const [index, edge] of automatic.entries())
      layout.set(edge.id, {
        loopDirectionDeg: Math.round(direction + index * spacing),
        loopSweepDeg: sweep,
      });
    return layout;
  }
  const intervals: { start: number; end: number }[] = [];
  for (const route of fixed.values()) {
    const centre = ((route.loopDirectionDeg % 360) + 360) % 360;
    const half = route.loopSweepDeg / 2 + 5;
    const start = centre - half,
      end = centre + half;
    if (start < 0) {
      intervals.push({ start: start + 360, end: 360 }, { start: 0, end });
    } else if (end > 360) {
      intervals.push({ start, end: 360 }, { start: 0, end: end - 360 });
    } else intervals.push({ start, end });
  }
  const merged: { start: number; end: number }[] = [];
  for (const interval of intervals.toSorted((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end)
      last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  const free: { start: number; end: number; count: number }[] = [];
  let end = 0;
  for (const interval of merged) {
    if (interval.start > end)
      free.push({ start: end, end: interval.start, count: 0 });
    end = interval.end;
  }
  if (end < 360) free.push({ start: end, end: 360, count: 0 });
  if (free.length > 1 && free[0]!.start === 0 && free.at(-1)!.end === 360) {
    const first = free.shift()!,
      last = free.at(-1)!;
    last.end = first.end + 360;
  }
  if (!free.length)
    free.push({ start: direction, end: direction + 360, count: 0 });
  for (let i = 0; i < automatic.length; i++) {
    let arc = free[0]!;
    for (const candidate of free)
      if (
        (candidate.end - candidate.start) / (candidate.count + 1) >
        (arc.end - arc.start) / (arc.count + 1)
      )
        arc = candidate;
    arc.count++;
  }
  let index = 0;
  for (const arc of free) {
    const spacing = (arc.end - arc.start) / Math.max(1, arc.count);
    for (let lane = 0; lane < arc.count; lane++) {
      const edge = automatic[index++]!;
      layout.set(edge.id, {
        loopDirectionDeg: Math.round(arc.start + (lane + 0.5) * spacing),
        loopSweepDeg: Math.max(
          10,
          Math.min(options.loopSweepDeg, spacing - 10),
        ),
      });
    }
  }
  return layout;
}

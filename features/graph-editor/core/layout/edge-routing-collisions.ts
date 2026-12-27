import {
  canRustCountCurveNodeCollisions,
  countRustCurveNodeCollisions,
} from "../../compute/wasm-routing";
import { getRustKernelReady } from "../../compute/rust-kernel";
import type { GraphEdge, GraphNode } from "../graph/model";
import {
  nodeGeometryWidth,
  nodeGeometryHeight,
  nodeGeometryClearance,
  NODE_SIZE_PX,
} from "../graph/node-size";
import {
  createCurveNodeDistance,
  type EdgeCurveGeometry,
  type EdgeCurvePoint,
} from "./edge-route-geometry";
import type { RoutingWork } from "./edge-routing-shared";

export function curveNodeBounds(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
  clearance = NODE_SIZE_PX,
  margin = 0,
) {
  let maximumOffset = 0;
  for (const distance of curve.controlPointDistancesPx)
    maximumOffset = Math.max(maximumOffset, Math.abs(distance));
  const reach = maximumOffset + clearance + margin;
  return {
    maximumOffset,
    x1: Math.min(source.x, target.x) - reach,
    x2: Math.max(source.x, target.x) + reach,
    y1: Math.min(source.y, target.y) - reach,
    y2: Math.max(source.y, target.y) + reach,
  };
}

export function outsideCurveBounds(
  node: GraphNode,
  bounds: ReturnType<typeof curveNodeBounds>,
) {
  const halfWidth = nodeGeometryWidth(node) / 2;
  const extra = Math.max(0, (nodeGeometryHeight(node) - NODE_SIZE_PX) / 2);
  return (
    node.x + halfWidth < bounds.x1 ||
    node.x - halfWidth > bounds.x2 ||
    node.y + extra < bounds.y1 ||
    node.y - extra > bounds.y2
  );
}

export function shouldUseRustCurveNodeCollisions(
  curve: EdgeCurveGeometry,
  source: GraphNode,
  target: GraphNode,
  nodes: GraphNode[],
  bounds = curveNodeBounds(source, target, curve),
) {
  if (!getRustKernelReady() || nodes.length < 32) return false;
  if (!canRustCountCurveNodeCollisions(curve, source, target)) return false;
  const controls = Math.min(
    curve.controlPointDistancesPx.length,
    curve.controlPointWeights.length,
  );
  if (controls === 0) return false;

  if (nodes.length < 256 && bounds.maximumOffset === 0) return false;
  let inside = 0;
  for (let index = 0; index < 16; index++) {
    const node = nodes[Math.floor((index * nodes.length) / 16)]!;
    if (!outsideCurveBounds(node, bounds)) inside++;
  }
  return inside >= 4;
}

export function countCurveNodeCollisions(
  curve: EdgeCurveGeometry,
  edge: GraphEdge,
  source: GraphNode,
  target: GraphNode,
  nodes: GraphNode[],
  work?: RoutingWork,
) {
  const bounds = curveNodeBounds(source, target, curve);
  if (shouldUseRustCurveNodeCollisions(curve, source, target, nodes, bounds)) {
    const result = countRustCurveNodeCollisions(
      curve,
      source,
      target,
      edge,
      nodes,
    );
    if (result) {
      if (work) work.units += result.units;
      return result.collisions;
    }
  }

  let count = 0;
  const distanceToNode = createCurveNodeDistance(source, target, curve);
  for (const node of nodes) {
    if (node.id === edge.source || node.id === edge.target) continue;
    if (outsideCurveBounds(node, bounds)) continue;
    if (work) work.units += 1;
    const clearance = nodeGeometryClearance(node, NODE_SIZE_PX / 2 + 6);
    if (distanceToNode(node, clearance) < clearance) count++;
  }
  return count;
}

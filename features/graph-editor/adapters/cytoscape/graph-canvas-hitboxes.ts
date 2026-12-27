import type { Core, EdgeSingular, NodeSingular, Position } from "cytoscape";

import type { EdgeId, GraphModel, NodeId } from "../../core/graph/model";

import type { RenderedPoint } from "../../core/view/types";
import { normalizeLoopStepSize } from "../../core/layout/edge-routing-loops";
import type { InlineEditTarget } from "../../core/graph/inline-edit-commit";
import { decodeCytoscapeId, getCytoscapeElement } from "./cytoscape-ids";

export type NodeHitbox = {
  id: NodeId;
  label: string;
  x: number;
  y: number;

  /** Size of the drawn vertex, border included. */
  width: number;
  height: number;

  /** Distance to the nearest vertex, if that leaves too little room. */
  gap?: number;
};

export type EdgeLabelHitbox = {
  id: EdgeId;

  isLoop: boolean;
  label: string;
  /** Labels of the two ends, so each edge can be told apart by name. */
  sourceLabel: string;
  targetLabel: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;

  sourceWidth: number;
  targetWidth: number;
  nodeHeight: number;
  x: number;
  y: number;

  /** Size of the drawn label with its background, if there is a label. */
  labelWidth?: number;
  labelHeight?: number;
  /** The largest press area before that of the nearest label, if limited. */
  labelRoom?: { width: number; height: number };
  bowPx: number;
  controlPointDistancesPx?: readonly number[];
  controlPointWeights?: readonly number[];
  loopDirectionDeg: number;
  loopSweepDeg: number;

  loopStepSizePx?: number;

  loopPoints?: readonly RenderedPoint[];
};

/** Room around a drawn vertex: wide to grab it, narrow while drawing edges. */
const HIT_AREAS = {
  select: { min: 72, margin: 12 },
  connect: { min: 56, margin: 3 },
};
/** Room for a finger around a label, or around the middle of an edge. */
const EDGE_LABEL_AREA_PX = 44;

/** How far the press area of a vertex reaches past its outline. */
export function nodeHitAreaMargin(
  { gap = Infinity, height }: Pick<NodeHitbox, "gap" | "height">,
  use: keyof typeof HIT_AREAS,
) {
  const { min, margin } = HIT_AREAS[use];
  // Close to another vertex, each takes a third of the gap and leaves the last
  // third to the edge between them.
  return Math.min(Math.max(margin, (min - height) / 2), Math.max(0, gap / 3));
}

export function nodeHitAreaSize(
  node: Pick<NodeHitbox, "gap" | "height" | "width">,
  use: keyof typeof HIT_AREAS,
) {
  const margin = nodeHitAreaMargin(node, use);
  return {
    width: node.width + margin * 2,
    height: node.height + margin * 2,
  };
}

export function edgeLabelHitArea({
  labelHeight = 0,
  labelRoom,
  labelWidth = 0,
}: Pick<EdgeLabelHitbox, "labelHeight" | "labelRoom" | "labelWidth">) {
  return (
    labelRoom ?? {
      width: Math.max(EDGE_LABEL_AREA_PX, labelWidth),
      height: Math.max(EDGE_LABEL_AREA_PX, labelHeight),
    }
  );
}

export function readNodeHitboxes(
  cy: Core,
  graph: GraphModel,
  options?: { ids: ReadonlySet<NodeId>; labels: ReadonlyMap<NodeId, string> },
): NodeHitbox[] {
  const labels =
    options?.labels ??
    new Map(graph.nodes.map((node) => [node.id, node.label]));
  const nodes = options
    ? [...options.ids]
        .map((id) => getCytoscapeElement(cy, id))
        .filter((node) => node.isNode() && !node.removed())
    : cy.nodes();

  return nodes.map((node) => {
    const id = decodeCytoscapeId(node.id());
    const position = node.renderedPosition();

    return {
      id,
      label: labels.get(id) ?? id,
      x: position.x,
      y: position.y,
      width: node.renderedOuterWidth(),
      height: node.renderedOuterHeight(),
    };
  });
}

export function readEdgeLabelHitboxes(
  cy: Core,
  graph: GraphModel,
  options?: {
    ids: ReadonlySet<EdgeId>;
    edges: ReadonlyMap<EdgeId, GraphModel["edges"][number]>;
    labels?: ReadonlyMap<NodeId, string>;
  },
): EdgeLabelHitbox[] {
  const edges =
    options?.edges ?? new Map(graph.edges.map((edge) => [edge.id, edge]));
  const nodeLabels =
    options?.labels ??
    new Map(graph.nodes.map((node) => [node.id, node.label]));
  const collection = options
    ? [...options.ids]
        .map((id) => getCytoscapeElement(cy, id))
        .filter((edge) => edge.isEdge() && !edge.removed())
    : cy.edges();
  const hitboxes: EdgeLabelHitbox[] = [];
  const zoom = cy.zoom();
  const nodeGeometry = new Map<
    string,
    {
      position: Position;
      width: number;
      height: number;
    }
  >();

  const geometryFor = (node: NodeSingular) => {
    const cached = nodeGeometry.get(node.id());
    if (cached) return cached;
    const geometry = {
      position: node.renderedPosition(),
      width: node.renderedOuterWidth(),
      height: node.renderedOuterHeight(),
    };
    nodeGeometry.set(node.id(), geometry);
    return geometry;
  };

  collection.forEach((edge) => {
    const id = decodeCytoscapeId(edge.id());
    const graphEdge = edges.get(id);

    if (!graphEdge) {
      return;
    }

    const position = readEdgeRenderedLabelPosition(edge);
    const label = edgeHitboxLabel(graphEdge, graph.settings.weighted);
    const labelBounds = label
      ? edge.renderedBoundingBox({
          includeNodes: false,
          includeEdges: false,
          includeLabels: true,
          includeMainLabels: true,
          includeSourceLabels: false,
          includeTargetLabels: false,
          includeOverlays: false,
        })
      : null;
    const source = geometryFor(edge.source());
    const target = geometryFor(edge.target());

    hitboxes.push({
      id,
      isLoop: graphEdge.source === graphEdge.target,
      label,
      sourceLabel: nodeLabels.get(graphEdge.source) ?? "",
      targetLabel: nodeLabels.get(graphEdge.target) ?? "",
      sourceX: source.position.x,
      sourceY: source.position.y,
      targetX: target.position.x,
      targetY: target.position.y,
      sourceWidth: source.width,
      targetWidth: target.width,
      nodeHeight: source.height,
      x: position.x,
      y: position.y,
      labelWidth: readSize(labelBounds?.w),
      labelHeight: readSize(labelBounds?.h),
      bowPx: readNumericEdgeData(edge, "bow", 0),
      controlPointDistancesPx: readNumericArrayEdgeData(
        edge,
        "controlPointDistances",
        [readNumericEdgeData(edge, "bow", 0)],
      ).map((distance) => distance * zoom),
      controlPointWeights: readNumericArrayEdgeData(
        edge,
        "controlPointWeights",
        [0.5],
      ),
      loopDirectionDeg: readDegreeEdgeData(edge, "loopDirection", -45),
      loopSweepDeg: readDegreeEdgeData(edge, "loopSweep", 70),
      loopStepSizePx:
        normalizeLoopStepSize(readNumericEdgeData(edge, "loopStepSize", 40)) *
        zoom,
      loopPoints:
        graphEdge.source === graphEdge.target
          ? readRenderedLoopPoints(edge)
          : undefined,
    });
  });

  return hitboxes;
}

function readRenderedLoopPoints(edge: EdgeSingular) {
  const controls = edge.renderedControlPoints?.();
  if (controls?.length !== 2) return undefined;
  const start = edge.renderedSourceEndpoint?.();
  const end = edge.renderedTargetEndpoint?.();
  const loopMidpoint = edge.renderedMidpoint?.();
  const points = [start, controls[0], loopMidpoint, controls[1], end];
  if (
    !points.every(
      (point): point is RenderedPoint =>
        point !== undefined &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y),
    )
  )
    return undefined;
  return points;
}

function readNumericArrayEdgeData(
  edge: EdgeSingular,
  key: string,
  fallback: readonly number[],
) {
  const value = edge.data(key);

  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  ) {
    return value as number[];
  }

  return [...fallback];
}

function readNumericEdgeData(
  edge: EdgeSingular,
  key: string,
  fallback: number,
) {
  const value = Number(edge.data(key));

  return Number.isFinite(value) ? value : fallback;
}

function readDegreeEdgeData(edge: EdgeSingular, key: string, fallback: number) {
  const value = edge.data(key);

  if (typeof value === "string" && value.endsWith("deg")) {
    const numeric = Number(value.slice(0, -3));
    return Number.isFinite(numeric) ? numeric : fallback;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function readInlineEditPosition(
  edit: InlineEditTarget,
  nodeHitboxes: NodeHitbox[],
  edgeLabelHitboxes: EdgeLabelHitbox[],
) {
  if (edit.kind === "node-label") {
    const node = nodeHitboxes.find((item) => item.id === edit.nodeId);

    return node ?? edit.fallbackPosition;
  }

  const edge = edgeLabelHitboxes.find((item) => item.id === edit.edgeId);

  return edge ?? edit.fallbackPosition;
}

export function readRenderedNodePosition(cy: Core | null, nodeId: NodeId) {
  if (!cy) {
    return null;
  }

  const node = getCytoscapeElement(cy, nodeId);

  if (node.empty() || !node.isNode()) {
    return null;
  }

  const position = (node as NodeSingular).renderedPosition();

  return { x: position.x, y: position.y };
}

export function readRenderedEdgeLabelPosition(cy: Core | null, edgeId: EdgeId) {
  if (!cy) {
    return null;
  }

  const edge = getCytoscapeElement(cy, edgeId);

  if (edge.empty() || !edge.isEdge()) {
    return null;
  }

  return readEdgeRenderedLabelPosition(edge as EdgeSingular);
}

function readEdgeRenderedLabelPosition(edge: EdgeSingular): RenderedPoint {
  const midpointProvider = edge as EdgeSingular & {
    renderedMidpoint?: () => Position;
  };
  const renderedMidpoint = midpointProvider.renderedMidpoint?.();

  if (
    renderedMidpoint &&
    Number.isFinite(renderedMidpoint.x) &&
    Number.isFinite(renderedMidpoint.y)
  ) {
    return renderedMidpoint;
  }

  const source = edge.source().renderedPosition();
  const target = edge.target().renderedPosition();

  if (edge.isLoop()) {
    return { x: source.x + 36, y: source.y - 36 };
  }

  return midpoint(source, target);
}

function readSize(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function edgeHitboxLabel(
  edge: GraphModel["edges"][number],
  weighted: boolean,
) {
  return edge.label ?? (weighted ? (edge.weight ?? "1") : "");
}

function midpoint(a: RenderedPoint, b: RenderedPoint): RenderedPoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

import type { EdgeRoutingMeta } from "../../core/layout/edge-routing";
import type {
  EdgeId,
  GraphColor,
  GraphEdge,
  GraphModel,
  GraphNode,
} from "../../core/graph/model";
import type { TikzFrame, TikzPoint } from "./tikz-coordinates";
import {
  sameBend,
  sameLoop,
  toCanvasBend,
  type CanvasBend,
  type CanvasLoop,
  type EdgePlacement,
} from "./tikz-curves";
import type { TikzEdge, TikzPicture } from "./tikz-picture";
import { normalizeLabel } from "./tikz-text";

/** Places a picture on the canvas: its scale and where its origin lies. */
export type TikzView = { pxPerCm: number; x: number; y: number };

export type EdgeRoutes = ReadonlyMap<EdgeId, EdgeRoutingMeta>;

/** What an edge looks like on the canvas, whichever side it comes from. */
export type EdgeShape = { bend: CanvasBend | null; loop: CanvasLoop | null };

export const PX_PER_CM = 80;
const MIN_ARROW_SCALE = 0.6;
const MAX_ARROW_SCALE = 2;
/** Nearest nodes closer than this overlap, and farther ones look lost. */
const MIN_NODE_GAP_PX = 64;
/** Nodes this close cover the edge between them, however it bends. */
const HIDDEN_CHORD_PX = 24;
const MAX_NODE_GAP_PX = 260;

export function toCanvasPoint(view: TikzView, point: TikzPoint) {
  return {
    x: view.x + point.x * view.pxPerCm,
    y: view.y - point.y * view.pxPerCm,
  };
}

export function toPaperPoint(view: TikzView, point: TikzPoint) {
  return {
    x: (point.x - view.x) / view.pxPerCm,
    y: (view.y - point.y) / view.pxPerCm,
  };
}

/** The end an edge starts from, which a lone tip at its start turns around. */
export function isReversed({ arrows }: TikzEdge) {
  return arrows.start && !arrows.end;
}

export function edgeEnds(edge: TikzEdge): [source: number, target: number] {
  return isReversed(edge) ? [edge.to, edge.from] : [edge.from, edge.to];
}

/**
 * The shape of a written edge. TikZ bends by angles, so the bow grows with the
 * distance of the nodes; `chordPx` is their distance on the canvas.
 */
export function tikzEdgeShape(
  { nodes }: TikzPicture,
  edge: TikzEdge,
  view: TikzView,
  chordPx?: number,
): EdgeShape {
  if (!edge.bend) return { bend: null, loop: edge.loop };
  const { distance, weight } = edge.bend;
  const from = nodes[edge.from]!;
  const to = nodes[edge.to]!;
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  const bend = toCanvasBend(
    { height: -distance, weight, exact: true },
    chordPx !== undefined && chord > 1e-6 ? chordPx / chord : view.pxPerCm,
  );
  const shape = { bend, loop: null };
  return isReversed(edge) ? flipShape(shape) : shape;
}

export function routeShape(
  edge: GraphEdge,
  route: EdgeRoutingMeta | undefined,
): EdgeShape {
  if (edge.source === edge.target)
    return {
      bend: null,
      loop: {
        directionDeg: route?.loopDirectionDeg ?? -45,
        sweepDeg: route?.loopSweepDeg ?? 70,
      },
    };
  return {
    bend: {
      bowPx: route?.controlPointDistancesPx[0] ?? 0,
      weight: route?.controlPointWeights[0] ?? 0.5,
    },
    loop: null,
  };
}

export type EdgeEnd = {
  node: GraphNode;
  /** Where the text places the node; a pixel turns a short edge visibly. */
  onPaper: TikzPoint;
};

/** How an edge between two nodes lies on the paper. */
export function placeEdge(
  from: EdgeEnd,
  to: EdgeEnd,
  frame: TikzFrame,
): EdgePlacement {
  const dx = to.onPaper.x - from.onPaper.x;
  const dy = to.onPaper.y - from.onPaper.y;
  return {
    chordPx: Math.hypot(to.node.x - from.node.x, to.node.y - from.node.y),
    directionDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    frame,
  };
}

/** The same curve, looked at from its other end. */
export function flipShape({ bend, loop }: EdgeShape): EdgeShape {
  return {
    bend: bend && { bowPx: -bend.bowPx || 0, weight: 1 - bend.weight },
    loop,
  };
}

export function sameShape(a: EdgeShape, b: EdgeShape, chordPx: number) {
  if (a.loop && b.loop) return sameLoop(a.loop, b.loop);
  return a.bend && b.bend
    ? chordPx < HIDDEN_CHORD_PX || sameBend(a.bend, b.bend, chordPx)
    : false;
}

const hasOneTip = ({ arrows }: TikzEdge) => arrows.start !== arrows.end;

/**
 * Whether the picture is a directed graph; null without an edge to tell. The
 * editor has one setting for all edges, so the majority decides.
 */
export function readDirection(edges: readonly TikzEdge[]) {
  const plain = edges.filter((edge) => !edge.loop);
  const relevant = plain.length > 0 ? plain : edges;
  if (relevant.length === 0) return null;
  return relevant.filter(hasOneTip).length * 2 >= relevant.length;
}

/** Whether TeX draws an edge the way a directed or undirected graph has it. */
export function fitsDirection(edge: TikzEdge, directed: boolean) {
  if (edge.hidesTips) return !directed;
  return directed ? hasOneTip(edge) : !edge.arrows.start && !edge.arrows.end;
}

/** Edges whose arrows the editor's single setting cannot show. */
export function mixedArrowEdges(edges: readonly TikzEdge[]) {
  const directed = readDirection(edges) ?? false;
  return edges.filter((edge) => !edge.loop && !fitsDirection(edge, directed));
}

export function readArrowScale(edges: readonly TikzEdge[]) {
  // The arrow that TikZ gives loops by itself says nothing about the others.
  const pointed = edges.filter((edge) => fitsDirection(edge, true));
  const edge =
    pointed.find(({ loop }) => !loop) ??
    pointed.find(({ arrowOption }) => arrowOption) ??
    pointed[0];
  const scale = edge?.arrows.scale;
  return scale === undefined
    ? null
    : Math.min(MAX_ARROW_SCALE, Math.max(MIN_ARROW_SCALE, scale));
}

export function shownNodeLabel(node: GraphNode, model: GraphModel) {
  return model.settings.showNodeLabels ? normalizeLabel(node.label) : "";
}

export function shownEdgeLabel(edge: GraphEdge, weighted: boolean) {
  return normalizeLabel(edge.label ?? (weighted ? (edge.weight ?? "1") : ""));
}

export function shownNodeColor(node: GraphNode): GraphColor | undefined {
  return node.color === "paper" ? undefined : node.color;
}

/** White lines are drawn in the usual dark color, so they count as default. */
export function shownEdgeColor(edge: GraphEdge): GraphColor | undefined {
  return edge.color === "paper" || edge.color === "white"
    ? undefined
    : edge.color;
}

/** Chooses a scale at which the nodes of an unknown picture neither touch nor scatter. */
export function chooseTikzView(picture: TikzPicture): TikzView {
  const gaps = nearestGaps(picture.nodes);
  let pxPerCm = PX_PER_CM;
  if (gaps.length > 0) {
    const smallest = gaps[0]!;
    const typical = gaps[Math.floor(gaps.length / 2)]!;
    if (smallest * pxPerCm < MIN_NODE_GAP_PX)
      pxPerCm = Math.min(800, MIN_NODE_GAP_PX / smallest);
    else if (typical * pxPerCm > MAX_NODE_GAP_PX)
      pxPerCm = Math.max(MAX_NODE_GAP_PX / typical, MIN_NODE_GAP_PX / smallest);
  }
  return { pxPerCm: Math.round(pxPerCm * 100) / 100, x: 0, y: 0 };
}

/** Sorted distances from each node to its nearest neighbour, zeros left out. */
function nearestGaps(nodes: readonly TikzPoint[]) {
  const sorted = nodes.toSorted((a, b) => a.x - b.x);
  const gaps: number[] = [];
  sorted.forEach((node, index) => {
    let nearest = Infinity;
    for (const step of [-1, 1])
      for (
        let other = sorted[index + step], next = index + step;
        other && Math.abs(other.x - node.x) < nearest;
        next += step, other = sorted[next]
      ) {
        const gap = Math.hypot(other.x - node.x, other.y - node.y);
        if (gap > 0.01) nearest = Math.min(nearest, gap);
      }
    if (Number.isFinite(nearest)) gaps.push(nearest);
  });
  return gaps.sort((a, b) => a - b);
}

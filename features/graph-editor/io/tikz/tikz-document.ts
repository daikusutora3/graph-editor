import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../../core/graph/model";
import type { EdgeRoutes } from "../../core/layout/edge-routing";
import {
  edgeEnds,
  fitsDirection,
  flipShape,
  isReversed,
  readArrowScale,
  readDirection,
  routeShape,
  sameShape,
  shownEdgeColor,
  shownEdgeLabel,
  shownNodeColor,
  shownNodeLabel,
  tikzEdgeShape,
  toCanvasPoint,
  type TikzView,
} from "./tikz-graph";
import type { TikzRecord } from "./tikz-record";
import { parseTikz } from "./tikz-parse";
import type { TikzEdge, TikzPicture } from "./tikz-picture";
import { normalizeLabel } from "./tikz-text";
import { createTikzTask } from "./tikz-write";

/** A TikZ text together with the graph it stands for. */
export type TikzDocument = {
  picture: TikzPicture;
  view: TikzView;
  /** The graph's ids for the nodes and edges of the picture, in its order. */
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
  /** Written by the editor and not edited as text since. */
  generated: boolean;
};

export function* createTikzDocumentTask(
  model: GraphModel,
  routes: EdgeRoutes,
): Generator<void, TikzDocument> {
  const { text, ...rest } = yield* createTikzTask(model, routes);
  return { picture: parseTikz(text), generated: true, ...rest };
}

/** Null when the record does not fit its own text. */
export function fromTikzRecord({
  text,
  ...rest
}: TikzRecord): TikzDocument | null {
  const picture = parseTikz(text);
  return picture.problems.length === 0 &&
    picture.nodes.length === rest.nodeIds.length &&
    picture.edges.length === rest.edgeIds.length
    ? { picture, ...rest }
    : null;
}

/** Rounding a coordinate moves a node by less than this. */
const POSITION_TOLERANCE_PX = 1;

export type NodeDifference = {
  position: boolean;
  label: boolean;
  color: boolean;
};

export type EdgeDifference = {
  ends: boolean;
  label: boolean;
  color: boolean;
  shape: boolean;
  arrows: boolean;
  /** Written from the graph edge's target to its source. */
  backwards: boolean;
};

/** Where a text no longer says what the graph shows, by picture index. */
export type TikzDifferences = {
  nodes: Map<number, NodeDifference>;
  edges: Map<number, EdgeDifference>;
  lostNodes: Set<number>;
  lostEdges: Set<number>;
  newNodes: GraphNode[];
  newEdges: GraphEdge[];
  isEmpty: boolean;
};

/**
 * Compares a document with a graph. Arrows that differ from the graph's one
 * setting are left to the author, except on the edges in `checkArrowsOf`.
 */
export function findTikzDifferences(
  { picture, view, nodeIds, edgeIds }: TikzDocument,
  model: GraphModel,
  routes: EdgeRoutes,
  checkArrowsOf?: ReadonlySet<EdgeId>,
): TikzDifferences {
  const { directed, weighted, arrowScale } = model.settings;
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
  const edgesById = new Map(model.edges.map((edge) => [edge.id, edge]));
  const nodes: TikzDifferences["nodes"] = new Map();
  const edges: TikzDifferences["edges"] = new Map();
  const lostNodes = new Set<number>();
  const lostEdges = new Set<number>();

  picture.nodes.forEach((written, index) => {
    const node = nodesById.get(nodeIds[index]!);
    if (!node) {
      lostNodes.add(index);
      return;
    }
    const point = toCanvasPoint(view, written);
    const difference = {
      position:
        Math.abs(point.x - node.x) > POSITION_TOLERANCE_PX ||
        Math.abs(point.y - node.y) > POSITION_TOLERANCE_PX,
      label: normalizeLabel(written.label) !== shownNodeLabel(node, model),
      color: written.color !== shownNodeColor(node),
    };
    if (difference.position || difference.label || difference.color)
      nodes.set(index, difference);
  });

  const direction = readDirection(picture.edges);
  const scale = readArrowScale(picture.edges);
  const turned = direction !== null && direction !== directed;
  const rescaled =
    directed && scale !== null && Math.abs(scale - arrowScale) > 0.005;
  const wrongArrows = (written: TikzEdge, id: EdgeId) => {
    if (!fitsDirection(written, directed))
      return turned || Boolean(checkArrowsOf?.has(id));
    return rescaled && !written.hidesTips;
  };

  picture.edges.forEach((written, index) => {
    const id = edgeIds[index]!;
    const edge = edgesById.get(id);
    if (!edge) {
      lostEdges.add(index);
      return;
    }
    const [source, target] = edgeEnds(written).map((node) => nodeIds[node]!);
    const flipped =
      !directed &&
      source !== target &&
      source === edge.target &&
      target === edge.source;
    const start = nodesById.get(edge.source)!;
    const end = nodesById.get(edge.target)!;
    const chord = Math.hypot(end.x - start.x, end.y - start.y);
    const shape = tikzEdgeShape(picture, written, view, chord);
    const difference = {
      ends: !flipped && (source !== edge.source || target !== edge.target),
      label: normalizeLabel(written.label) !== shownEdgeLabel(edge, weighted),
      color: written.color !== shownEdgeColor(edge),
      shape: !sameShape(
        flipped ? flipShape(shape) : shape,
        routeShape(edge, routes.get(id)),
        chord,
      ),
      arrows: wrongArrows(written, id),
      backwards: isReversed(written) !== flipped,
    };
    if (
      difference.ends ||
      difference.label ||
      difference.color ||
      difference.shape ||
      difference.arrows
    )
      edges.set(index, difference);
  });

  const writtenNodes = new Set(nodeIds);
  const writtenEdges = new Set(edgeIds);
  const newNodes = model.nodes.filter(({ id }) => !writtenNodes.has(id));
  const newEdges = model.edges.filter(({ id }) => !writtenEdges.has(id));
  return {
    nodes,
    edges,
    lostNodes,
    lostEdges,
    newNodes,
    newEdges,
    isEmpty:
      nodes.size +
        edges.size +
        lostNodes.size +
        lostEdges.size +
        newNodes.length +
        newEdges.length ===
      0,
  };
}

import type { EdgeId, GraphModel } from "../../core/graph/model";
import {
  createTikzDocumentTask,
  findTikzDifferences,
  type TikzDifferences,
  type TikzDocument,
} from "./tikz-document";
import type { EdgeRoutes } from "../../core/layout/edge-routing";
import { PatchContext, type PatchOptions } from "./patch/context";
import { applyTikzPatch } from "./tikz-patch";

const MAX_ROUNDS = 6;
/** From this share of moved nodes on, the graph counts as laid out anew. */
const LAYOUT_SHARE = 0.9;

/**
 * Brings a document in line with a changed graph. Only what differs is
 * rewritten, so formatting, comments and anything the canvas cannot show stay.
 */
export function* updateTikzDocumentTask(
  document: TikzDocument,
  model: GraphModel,
  routes: EdgeRoutes,
): Generator<void, TikzDocument> {
  let differences = findTikzDifferences(document, model, routes);
  if (differences.isEmpty) return document;

  const kept = document.nodeIds.length - differences.lostNodes.size;
  const moved = [...differences.nodes.values()].filter(
    ({ position }) => position,
  ).length;
  const isNewLayout = moved >= kept * LAYOUT_SHARE;
  if (isNewLayout && document.generated)
    return yield* createTikzDocumentTask(model, routes);
  let start = document;
  if (isNewLayout && (kept === 0 || kept >= 3) && isRelocatable(document)) {
    start = { ...document, view: originAtCorner(document, model) };
    differences = findTikzDifferences(start, model, routes);
  }
  return (
    (yield* patchTask(start, model, routes, differences)) ??
    (yield* patchTask(document, model, routes, everything(document, model), {
      ownStyle: true,
    })) ??
    (yield* createTikzDocumentTask(model, routes))
  );
}

function* patchTask(
  document: TikzDocument,
  model: GraphModel,
  routes: EdgeRoutes,
  differences: TikzDifferences,
  options: PatchOptions = {},
): Generator<void, TikzDocument | null> {
  const newEdges = new Set<EdgeId>(differences.newEdges.map(({ id }) => id));
  let current = document;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (differences.isEmpty) return current;
    yield;
    const apply = (patchOptions: PatchOptions) =>
      applyTikzPatch(
        new PatchContext(current, model, routes, differences, patchOptions),
      );
    const next = apply(options) ?? apply({ ...options, keepNames: true });
    if (!next || next.picture.text === current.picture.text) return null;
    current = next;
    yield;
    differences = findTikzDifferences(current, model, routes, newEdges);
  }
  return null;
}

/** Whether all that is drawn can move without leaving something behind. */
function isRelocatable({ picture }: TikzDocument) {
  return (
    picture.statements.every(({ plain }) => plain) &&
    picture.nodes.every(({ isPoint }) => !isPoint)
  );
}

function originAtCorner({ view }: TikzDocument, { nodes }: GraphModel) {
  if (nodes.length === 0) return view;
  return {
    ...view,
    x: nodes.reduce((least, { x }) => Math.min(least, x), Infinity),
    y: nodes.reduce((most, { y }) => Math.max(most, y), -Infinity),
  };
}

/** Writes every node and edge again and leaves the rest of the text alone. */
function everything(
  { nodeIds, edgeIds }: TikzDocument,
  model: GraphModel,
): TikzDifferences {
  return {
    nodes: new Map(),
    edges: new Map(),
    lostNodes: new Set(nodeIds.keys()),
    lostEdges: new Set(edgeIds.keys()),
    newNodes: model.nodes,
    newEdges: model.edges,
    isEmpty: false,
  };
}

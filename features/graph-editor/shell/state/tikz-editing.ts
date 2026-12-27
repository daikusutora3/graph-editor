import type { StoredTikz } from "../../adapters/browser/stored-tikz";
import { sameGraph } from "../../core/graph/graph-utils";
import type { EdgeId, GraphModel } from "../../core/graph/model";
import type { EdgeRoutes } from "../../core/layout/edge-routing";
import {
  createTikzDocumentTask,
  fromTikzRecord,
  type TikzDocument,
} from "../../io/tikz/tikz-document";
import { rebaseTikzDraft } from "../../io/tikz/tikz-draft";
import type { EdgeShape } from "../../io/tikz/tikz-graph";
import {
  mergeTikzText,
  openTikzText,
  pinEdgeShapes,
} from "../../io/tikz/tikz-merge";
import { parseTikz } from "../../io/tikz/tikz-parse";
import { updateTikzDocumentTask } from "../../io/tikz/tikz-update";
import type { TikzDraft, TikzSession } from "./tikz-atoms";

export { fromTikzRecord, mergeTikzText, openTikzText };

const MAX_PINNING_PASSES = 6;

export function* documentTask(
  session: TikzSession | null,
  earlier: StoredTikz | null,
  graph: GraphModel,
  routes: EdgeRoutes,
): Generator<void, TikzDocument> {
  const known = earlier && fromTikzRecord(earlier);
  if (known && isAbout(known, graph)) {
    yield;
    const document = withLaterTyping(session, known, graph);
    yield;
    return yield* updateTikzDocumentTask(document, graph, routes);
  }
  return session && isAbout(session.document, graph)
    ? yield* updateTikzDocumentTask(session.document, graph, routes)
    : yield* createTikzDocumentTask(graph, routes);
}

/** Undo takes back a change of the graph, but no comment typed after it. */
function withLaterTyping(
  session: TikzSession | null,
  document: TikzDocument,
  graph: GraphModel,
): TikzDocument {
  if (!session || session.document.picture.text === session.arrival)
    return document;
  const text = rebaseTikzDraft(
    session.arrival,
    session.document.picture.text,
    document.picture.text,
  );
  const { merge } = mergeTikzText(document, text, graph);
  return merge && sameGraph(merge.model, graph) ? merge.document : document;
}

/** Whether a graph grew out of the one that a document stands for. */
export function isAbout({ nodeIds }: TikzDocument, { nodes }: GraphModel) {
  if (nodeIds.length === 0 || nodes.length === 0) return true;
  const known = new Set(nodeIds);
  return nodes.some(({ id }) => known.has(id));
}

/** Fixes the edges that the canvas would draw differently from the text. */
export async function pinTikzShapes(
  model: GraphModel,
  shapes: ReadonlyMap<EdgeId, EdgeShape>,
  routeGraph: (graph: GraphModel) => Promise<EdgeRoutes | null>,
): Promise<{ graph: GraphModel; routes: EdgeRoutes } | null> {
  let graph = model;
  for (let pass = 0; ; pass += 1) {
    // Other edges can make room for a fixed one, so they are checked again.
    // eslint-disable-next-line no-await-in-loop
    const routes = await routeGraph(graph);
    if (!routes) return null;
    const pinned =
      pass < MAX_PINNING_PASSES ? pinEdgeShapes(graph, shapes, routes) : graph;
    if (pinned === graph) return { graph, routes };
    graph = pinned;
  }
}

/** Brings a draft in line with a text that has changed around it. */
export function carryDraft(
  base: string,
  draft: Pick<TikzDraft, "text" | "isOpened">,
  { picture }: TikzDocument,
): TikzDraft {
  const text = draft.isOpened
    ? draft.text
    : rebaseTikzDraft(base, draft.text, picture.text);
  // Problems move with the text around them, so they are looked up again.
  const { problems } = parseTikz(text);
  return { ...draft, text, problems: problems.length > 0 ? problems : null };
}

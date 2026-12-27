import { atom, type Getter, type Setter } from "jotai";

import {
  readStoredTikz,
  writeStoredTikz,
  type StoredTikz,
} from "../../adapters/browser/stored-tikz";
import { runInSlices } from "../../compute/run-in-slices";
import { replaceModelCommand } from "../../core/graph/graph-intents";
import { prepareGraphPatch } from "../../core/graph/graph-patch";
import { sameSerializableValue } from "../../core/graph/graph-utils";
import type { EdgeId, GraphModel } from "../../core/graph/model";
import {
  createTikzDocumentTask,
  type TikzDocument,
} from "../../io/tikz/tikz-document";
import { rebaseTikzDraft } from "../../io/tikz/tikz-draft";
import type { EdgeRoutes } from "../../core/layout/edge-routing";
import type { EdgeShape } from "../../io/tikz/tikz-graph";
import {
  mergeTikzText,
  openTikzText,
  pinEdgeShapes,
} from "../../io/tikz/tikz-merge";
import { parseTikz } from "../../io/tikz/tikz-parse";
import type { TikzProblem } from "../../io/tikz/tikz-picture";
import { fromTikzRecord, toTikzRecord } from "../../io/tikz/tikz-record";
import { updateTikzDocumentTask } from "../../io/tikz/tikz-update";
import { graphAtom, graphRevisionAtom } from "./graph-atoms";
import {
  executeCommandAtom,
  futureAtom,
  historyAtom,
  redoAtom,
  undoAtom,
} from "./history-atoms";

/** The TikZ text of the graph, and what has been typed into it since. */
export type TikzSession = {
  document: TikzDocument;
  /** The graph that the document has been brought in line with. */
  graph: GraphModel;
  /** How the canvas draws its edges; null until the canvas has told. */
  routes: EdgeRoutes | null;
  /** The text when the graph became this one, before edits that left it alone. */
  arrival: string;
  draft: TikzDraft | null;
};

/** Typed text that is not in the graph yet. */
type TikzDraft = {
  text: string;
  /** Why it cannot be read; null as long as nobody has tried. */
  problems: readonly TikzProblem[] | null;
  /** Opened as a whole, so it starts a new graph. */
  isOpened?: boolean;
};

/** What the text needs from the canvas. */
export type TikzCanvas = {
  routeGraph: (
    graph: GraphModel,
    signal: AbortSignal,
  ) => Promise<EdgeRoutes | null>;
  adoptRoutes: (graph: GraphModel, routes: EdgeRoutes) => void;
  /** Waits for a drag to end, which a change of the graph would break off. */
  whenReleased: () => Promise<void>;
};

/** The text of a graph that undo or redo can bring back. */
type TikzSnapshot = StoredTikz & { graph: GraphModel };

const MAX_SNAPSHOTS = 60;
const MAX_SNAPSHOT_CHARS = 8_000_000;
const MAX_PINNING_PASSES = 6;

export const tikzSessionAtom = atom<TikzSession | null>(null);
const tikzSnapshotsAtom = atom<readonly TikzSnapshot[]>([]);
/** Undefined until the text from the last visit has been read. */
const storedTikzAtom = atom<StoredTikz | null | undefined>(undefined);
/** A text to continue with as soon as there is a session. */
const openedTextAtom = atom<string | null>(null);

/** What the text field shows; null while there is nothing to show yet. */
export const tikzTextAtom = atom((get) => {
  const session = get(tikzSessionAtom);
  return session && currentText(session);
});

/** Whether the text is still to be written, or to be written anew. */
export const tikzIsMissingAtom = atom((get) => get(tikzSessionAtom) === null);

/** Whether typed text has to be corrected before the graph can follow it. */
export const tikzIsWaitingAtom = atom((get) =>
  Boolean(get(tikzSessionAtom)?.draft?.problems),
);

/** Only a pending draft needs to follow graph edits while the dock is closed. */
export const tikzDueTextAtom = atom((get) => {
  const session = get(tikzSessionAtom);
  if (session?.draft?.problems !== null || !session.routes) return undefined;
  return session.graph === get(graphAtom) ? session.draft.text : undefined;
});

/** Whether a text waits for its graph: an opened one, or one before an undo. */
export const tikzHasWaitingTextAtom = atom((get) => {
  if (get(tikzSessionAtom)) return false;
  if (get(openedTextAtom) !== null) return true;
  const snapshots = get(tikzSnapshotsAtom);
  if (!snapshots.length) return false;
  const graph = get(graphAtom);
  return snapshots.some((known) => sameGraph(known.graph, graph));
});

/** Whether there is a text of the graph, be it from the last visit. */
export const tikzHasTextAtom = atom((get) => {
  if (get(tikzSessionAtom) || get(tikzHasWaitingTextAtom)) return true;
  const stored = get(storedTikzAtom);
  return (stored === undefined ? readStoredTikz() : stored) !== null;
});

/** Brings the text in line with a graph as the canvas draws it. */
export const syncTikzAtom = atom(
  null,
  async (
    get,
    set,
    { graph, routes }: { graph: GraphModel; routes: EdgeRoutes },
    signal: AbortSignal,
  ) => {
    const before = get(tikzSessionAtom);
    if (get(graphAtom) !== graph) return;
    if (before?.graph === graph && before.routes === routes) return;
    const stored = before ? null : takeStoredTikz(get, set);
    const earlier =
      before?.graph === graph
        ? null
        : (get(tikzSnapshotsAtom).findLast((known) =>
            sameGraph(known.graph, graph),
          ) ?? stored);
    const document = await runInSlices(
      documentTask(before, earlier, graph, routes),
      signal,
    );
    const session = get(tikzSessionAtom);
    if (
      !document ||
      get(graphAtom) !== graph ||
      session?.document !== before?.document
    ) {
      if (stored && !session) set(storedTikzAtom, stored);
      return;
    }
    const opened = get(openedTextAtom);
    if (opened !== null) {
      set(openedTextAtom, null);
      moveTo(get, set, { document, graph, routes });
      set(tikzSessionAtom, {
        ...get(tikzSessionAtom)!,
        draft: { text: opened, problems: null, isOpened: true },
      });
      return;
    }
    // What is half typed stays behind when undo leads to another picture.
    const isLeft =
      session !== null &&
      !session.draft?.isOpened &&
      !isAbout(session.document, graph);
    moveTo(
      get,
      set,
      { document, graph, routes },
      session?.draft && !isLeft
        ? carryDraft(session.document.picture.text, session.draft, document)
        : earlier?.draft
          ? carryDraft(earlier.text, { text: earlier.draft }, document)
          : null,
      isLeft ? session.draft : null,
    );
  },
);

function* documentTask(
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
function isAbout({ nodeIds }: TikzDocument, { nodes }: GraphModel) {
  if (nodeIds.length === 0 || nodes.length === 0) return true;
  const known = new Set(nodeIds);
  return nodes.some(({ id }) => known.has(id));
}

/** Takes over typed text. `base` is the text that the typing started from. */
export const typeTikzAtom = atom(
  null,
  (get, set, typed: string, base: string) => {
    const session = get(tikzSessionAtom);
    if (!session) return;
    const text = rebaseTikzDraft(base, typed, currentText(session));
    const isBack = text === session.document.picture.text;
    set(tikzSessionAtom, {
      ...session,
      draft: isBack ? null : { ...session.draft, text, problems: null },
    });
  },
);

/**
 * Turns typed text into a change of the graph, or finds out why it cannot be
 * one. Resolves to the changed graph.
 */
export const applyTikzDraftAtom = atom(
  null,
  async (
    get,
    set,
    canvas: TikzCanvas,
    signal: AbortSignal,
  ): Promise<{ graph: GraphModel; isNew: boolean } | null> => {
    const session = get(tikzSessionAtom);
    const graph = get(graphAtom);
    if (!session?.draft || !session.routes || session.graph !== graph)
      return null;
    const { document, draft, routes } = session;
    const { isOpened, text } = draft;
    const settle = (patch: Partial<TikzSession>) =>
      set(tikzSessionAtom, { ...get(tikzSessionAtom)!, ...patch });
    const isReady = async () => {
      await canvas.whenReleased();
      const latest = get(tikzSessionAtom);
      return (
        !signal.aborted &&
        get(graphAtom) === graph &&
        latest?.document === document &&
        latest.draft?.text === text
      );
    };

    // Undoing text in its field goes back to a graph that the history knows.
    const step = findHistoryStep(get, text);
    if (step) {
      if (!(await isReady())) return null;
      set(step.atom);
      const next = get(graphAtom);
      moveTo(get, set, { document: step.document, graph: next, routes: null });
      return { graph: next, isNew: false };
    }

    const { picture, merge } = isOpened
      ? openTikzText(text, graph)
      : mergeTikzText(document, text, graph);
    if (!merge) {
      settle({ draft: { ...draft, problems: picture.problems } });
      return null;
    }
    const routed = await pinTikzShapes(merge.model, merge.shapes, (model) =>
      sameGraph(model, graph)
        ? Promise.resolve(routes)
        : canvas.routeGraph(model, signal),
    );
    if (!routed || !(await isReady())) return null;
    if (sameGraph(routed.graph, graph)) {
      settle({ document: merge.document, draft: null });
      return null;
    }
    canvas.adoptRoutes(routed.graph, routed.routes);
    const result = set(executeCommandAtom, replaceModelCommand(routed.graph));
    if (result.status === "rejected") {
      canvas.adoptRoutes(graph, routes);
      const problem = { code: "too-large", start: 0, end: 0, detail: "" };
      settle({ draft: { ...draft, problems: [problem as TikzProblem] } });
      return null;
    }
    moveTo(get, set, {
      document: merge.document,
      graph: result.graph,
      routes: routed.routes,
    });
    return { graph: result.graph, isNew: merge.isNew || Boolean(isOpened) };
  },
);

/** Fixes the edges that the canvas would draw differently from the text. */
async function pinTikzShapes(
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

/**
 * Starts a new text with the next graph, which has nothing to do with this one.
 * Undo still brings the old text back together with its graph.
 */
export const leaveTikzDocumentAtom = atom(
  null,
  (get, set, graph: GraphModel) => {
    const session = get(tikzSessionAtom);
    const record = session ? toStoredTikz(session) : takeStoredTikz(get, set);
    if (record) keepSnapshot(get, set, graph, record);
    set(tikzSessionAtom, null);
    writeStoredTikz(null);
  },
);

/** Continues with another text, whose graph takes the place of this one. */
export const openTikzTextAtom = atom(null, (get, set, text: string) => {
  set(leaveTikzDocumentAtom, get(graphAtom));
  set(openedTextAtom, text);
});

/** What has to be stored for the text to come back as it is. */
export function toStoredTikz({ document, draft }: TikzSession): StoredTikz {
  return { ...toTikzRecord(document), draft: draft?.text ?? null };
}

/** The text from the last visit, for the first document only. */
function takeStoredTikz(get: Getter, set: Setter) {
  const stored = get(storedTikzAtom);
  set(storedTikzAtom, null);
  return stored === undefined ? readStoredTikz() : stored;
}

function currentText({ document, draft }: TikzSession) {
  return draft?.text ?? document.picture.text;
}

function moveTo(
  get: Getter,
  set: Setter,
  next: Pick<TikzSession, "document" | "graph" | "routes">,
  draft: TikzDraft | null = null,
  oldDraft: TikzDraft | null = null,
) {
  const session = get(tikzSessionAtom);
  const { text } = next.document.picture;
  const isSame = session !== null && sameGraph(session.graph, next.graph);
  if (session && !isSame) {
    // Opening a text has kept the draft that it took the place of.
    const known = session.draft?.isOpened
      ? get(tikzSnapshotsAtom).find(({ graph }) =>
          sameGraph(graph, session.graph),
        )
      : null;
    keepSnapshot(get, set, session.graph, {
      ...toTikzRecord(session.document),
      draft: known?.draft ?? oldDraft?.text ?? null,
    });
  }
  set(tikzSessionAtom, {
    ...next,
    arrival: isSame ? session.arrival : text,
    draft: draft?.text === text ? null : draft,
  });
}

/** Brings a draft in line with a text that has changed around it. */
function carryDraft(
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

function keepSnapshot(
  get: Getter,
  set: Setter,
  graph: GraphModel,
  record: StoredTikz,
) {
  const snapshots = [
    ...get(tikzSnapshotsAtom).filter((known) => !sameGraph(known.graph, graph)),
    { ...record, graph },
  ];
  let start = snapshots.length;
  let chars = 0;
  while (start > 0 && snapshots.length - start < MAX_SNAPSHOTS) {
    chars += snapshots[start - 1]!.text.length;
    if (chars > MAX_SNAPSHOT_CHARS && start < snapshots.length) break;
    start -= 1;
  }
  set(tikzSnapshotsAtom, snapshots.slice(start));
}

/** The step of undo or redo that leads to a graph with exactly this text. */
function findHistoryStep(get: Getter, text: string) {
  const known = get(tikzSnapshotsAtom).filter(
    (snapshot) => snapshot.text === text,
  );
  if (known.length === 0) return null;
  const revision = get(graphRevisionAtom);
  const last = get(historyAtom).at(-1);
  const next = get(futureAtom)[0];
  const steps = [
    { atom: undoAtom, from: last?.afterRevision, patch: last?.backward },
    { atom: redoAtom, from: next?.beforeRevision, patch: next?.forward },
  ];
  for (const { atom: step, from, patch } of steps) {
    if (!patch || from !== revision) continue;
    const { after } = prepareGraphPatch(get(graphAtom), patch);
    const snapshot = known.find(({ graph }) => sameGraph(graph, after));
    const document = snapshot && fromTikzRecord(snapshot);
    if (document) return { atom: step, document };
  }
  return null;
}

function sameGraph(a: GraphModel, b: GraphModel) {
  return (
    a === b ||
    (sameItems(a.nodes, b.nodes) &&
      sameItems(a.edges, b.edges) &&
      sameSerializableValue(a.settings, b.settings))
  );
}

function sameItems<T>(a: readonly T[], b: readonly T[]) {
  return (
    a === b ||
    (a.length === b.length &&
      a.every((item, index) => sameSerializableValue(item, b[index])))
  );
}

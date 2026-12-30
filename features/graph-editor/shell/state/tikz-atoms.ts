import { atom, type Getter, type Setter } from "jotai";

import {
  readStoredTikz,
  writeStoredTikz,
  type StoredTikz,
} from "../../adapters/browser/stored-tikz";
import { runInSlices } from "../../compute/run-in-slices";
import { replaceModelCommand } from "../../core/graph/graph-intents";
import { prepareGraphPatch } from "../../core/graph/graph-patch";
import { sameGraph } from "../../core/graph/graph-utils";
import type { GraphModel } from "../../core/graph/model";
import type { TikzDocument } from "../../io/tikz/tikz-document";
import { rebaseTikzDraft } from "../../io/tikz/tikz-draft";
import { countLines } from "../../io/tikz/tikz-lines";
import { tikzOutput } from "../../io/tikz/tikz-output";
import type { EdgeRoutes } from "../../core/layout/edge-routing";
import type { TikzProblem } from "../../io/tikz/tikz-picture";
import { toTikzRecord } from "../../io/tikz/tikz-record";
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
export type TikzDraft = {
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

// A session is created only after the editor code has loaded. Keeping this
// per store also keeps a failed or cancelled load away from saved drafts.
type TikzEditing = typeof import("./tikz-editing");
const tikzEditingAtom = atom<TikzEditing | null>(null);
export const tikzLoadFailedAtom = atom(false);
const tikzAttemptAtom = atom(0);
export const tikzRetryAtom = atom(
  (get) => get(tikzAttemptAtom),
  (_get, set) => {
    set(tikzLoadFailedAtom, false);
    set(tikzAttemptAtom, (attempt) => attempt + 1);
  },
);

export const tikzSessionAtom = atom<TikzSession | null>(null);

/** The dock and the export panel share the applied figure, even while typing. */
const appliedPictureAtom = atom(
  (get) => get(tikzSessionAtom)?.document.picture,
);
export const tikzOutputAtom = atom((get) => {
  const picture = get(appliedPictureAtom);
  return picture ? tikzOutput(picture) : null;
});

const tikzSnapshotsAtom = atom<readonly TikzSnapshot[]>([]);
/** Undefined before restoration, a shared record while pending, then null. */
const storedTikzAtom = atom<StoredTikz | null | undefined>(undefined);
/** A text to continue with as soon as there is a session. */
const openedTextAtom = atom<string | null>(null);

/** What the text field shows; null while there is nothing to show yet. */
export const tikzTextAtom = atom((get) => {
  const session = get(tikzSessionAtom);
  return session && currentText(session);
});

export const tikzLineCountAtom = atom((get) =>
  countLines(get(tikzTextAtom) ?? ""),
);

/** Don't offer the previous graph's code while a new drawing is being written. */
export const tikzCurrentTextAtom = atom((get) =>
  get(tikzSessionAtom)?.graph === get(graphAtom) ? get(tikzTextAtom) : null,
);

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
  return storedTikz(get) !== null;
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
    let editing = get(tikzEditingAtom);
    if (!editing) {
      if (signal.aborted) return;
      try {
        editing = await import("./tikz-editing");
      } catch {
        if (
          !signal.aborted &&
          !get(tikzEditingAtom) &&
          get(graphAtom) === graph
        )
          set(tikzLoadFailedAtom, true);
        return;
      }
      if (
        signal.aborted ||
        get(graphAtom) !== graph ||
        get(tikzSessionAtom) !== before
      )
        return;
      set(tikzEditingAtom, editing);
      set(tikzLoadFailedAtom, false);
    }
    const { documentTask, isAbout, carryDraft } = editing;
    // The dock and export panel can request the first document together.
    // Parse the saved record once and keep it until one request commits.
    const stored = before ? null : storedTikz(get);
    if (stored) set(storedTikzAtom, stored);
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
      signal.aborted ||
      get(graphAtom) !== graph ||
      session?.document !== before?.document
    )
      return;
    if (!before) set(storedTikzAtom, null);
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
    const { fromTikzRecord, mergeTikzText, openTikzText, pinTikzShapes } =
      get(tikzEditingAtom)!;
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
    const step = findHistoryStep(get, text, fromTikzRecord);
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

/**
 * Starts a new text with the next graph, which has nothing to do with this one.
 * Undo still brings the old text back together with its graph.
 */
export const leaveTikzDocumentAtom = atom(
  null,
  (get, set, graph: GraphModel) => {
    const session = get(tikzSessionAtom);
    const record = session ? toStoredTikz(session) : storedTikz(get);
    set(storedTikzAtom, null);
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
function storedTikz(get: Getter) {
  const stored = get(storedTikzAtom);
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
function findHistoryStep(
  get: Getter,
  text: string,
  fromTikzRecord: TikzEditing["fromTikzRecord"],
) {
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

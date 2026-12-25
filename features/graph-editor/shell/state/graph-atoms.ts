import { atom } from "jotai";

import { createEmptyGraphModel } from "../../core/graph/graph-factory";
import type { GraphModel } from "../../core/graph/model";
import {
  cancelScheduledStoredGraphWrite,
  readStoredGraph,
  scheduleStoredGraphWrite,
} from "../../adapters/browser/stored-graph";

const initialGraph: GraphModel = createEmptyGraphModel();

type GraphStorageState = {
  graph: GraphModel;
  status: "pending" | "ready";
};

const storedGraphAtom = atom<GraphStorageState>({
  graph: initialGraph,
  status: "pending",
});
export const graphRevisionAtom = atom(0);
/**
 * Counts every change and never goes back. Undo restores an earlier revision, and
 * the next edit reuses its number, so a revision cannot identify graph content.
 */
export const graphChangeCountAtom = atom(0);

storedGraphAtom.onMount = (setGraph) => {
  const storedGraph = readStoredGraph();

  setGraph({
    graph: storedGraph ?? initialGraph,
    status: "ready",
  });
};

export const graphStorageReadyAtom = atom(
  (get) => get(storedGraphAtom).status === "ready",
);

export const graphIsEmptyAtom = atom((get) => {
  const graph = get(storedGraphAtom).graph;
  return graph.nodes.length === 0 && graph.edges.length === 0;
});

export const graphAtom = atom((get) => get(storedGraphAtom).graph);

export const graphSettingsAtom = atom((get) => get(graphAtom).settings);
export const graphHasNodesAtom = atom((get) => get(graphAtom).nodes.length > 0);
export const graphHasEdgesAtom = atom((get) => get(graphAtom).edges.length > 0);

export const commitGraphAtom = atom(
  null,
  (get, set, graph: GraphModel, serialized?: string) => {
    set(storedGraphAtom, { graph, status: "ready" });
    set(graphChangeCountAtom, get(graphChangeCountAtom) + 1);
    scheduleStoredGraphWrite(graph, serialized);
  },
);

export const syncExternalGraphAtom = atom(
  null,
  (get, set, graph: GraphModel) => {
    cancelScheduledStoredGraphWrite();
    set(storedGraphAtom, { graph, status: "ready" });
    set(graphRevisionAtom, get(graphRevisionAtom) + 1);
    set(graphChangeCountAtom, get(graphChangeCountAtom) + 1);
  },
);

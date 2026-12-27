import { edgeBendFromRenderedPointer } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import { createStore } from "jotai/vanilla";
import {
  parseStoredGraph,
  serializeStoredGraphForWrite,
} from "@/features/graph-editor/adapters/browser/stored-graph";
import { updateEdgeCommand } from "@/features/graph-editor/core/graph/graph-intents";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { edgeCurveMidpoint } from "@/features/graph-editor/core/layout/edge-route-geometry";
import {
  emptyEdgeRoutingContinuitySnapshot,
  readPreviousAutomaticRoutingMeta,
  updateAutomaticRoutingSnapshot,
} from "@/features/graph-editor/core/layout/edge-routing-continuity";
import {
  computeEdgeRouting,
  type EdgeRoutingMeta,
} from "@/features/graph-editor/core/layout/edge-routing";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  historyAtom,
  redoAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { createVerification } from "../assertions";
import {
  baseGraph,
  obstructedGraph,
  routeMeta,
  routingSignature,
} from "../../fixtures/route-examples";

const { expect, finish } = createVerification("Route manual");

const previousPositiveRoute = new Map<string, EdgeRoutingMeta>([
  ["ab", routeMeta(64)],
]);
expect(
  computeEdgeRouting(obstructedGraph, {
    previousMeta: previousPositiveRoute,
  }).get("ab")!.bowPx < 0,
  "node collision avoidance should switch sides when the stable side becomes obstructed",
);

const manualGraph: GraphModel = {
  ...baseGraph,
  edges: [
    {
      id: "manual",
      source: "a",
      target: "b",
      routing: { bowPx: 48 },
    },
  ],
};
const manualRoute = computeEdgeRouting(manualGraph).get("manual");
expect(
  manualRoute?.bowPx === 48 && manualRoute.controlPointDistancesPx[0] === 48,
  "manual routing.bowPx should win over automatic routing",
);

const automaticBeforeManual = computeEdgeRouting({
  ...manualGraph,
  edges: [{ ...manualGraph.edges[0]!, routing: undefined }],
});
const automaticSnapshot = updateAutomaticRoutingSnapshot(
  { ...manualGraph, edges: [{ ...manualGraph.edges[0]!, routing: undefined }] },
  emptyEdgeRoutingContinuitySnapshot(),
  automaticBeforeManual,
);
const manualDuringEdit = computeEdgeRouting(manualGraph, {
  previousMeta: readPreviousAutomaticRoutingMeta(
    manualGraph,
    automaticSnapshot,
  ),
});
const snapshotDuringEdit = updateAutomaticRoutingSnapshot(
  manualGraph,
  automaticSnapshot,
  manualDuringEdit,
);
const reversed = {
  ...manualGraph,
  edges: [{ ...manualGraph.edges[0]!, source: "b", target: "a" }],
};
expect(
  readPreviousAutomaticRoutingMeta(reversed, snapshotDuringEdit).size === 0 &&
    readPreviousAutomaticRoutingMeta(
      manualGraph,
      updateAutomaticRoutingSnapshot(
        reversed,
        snapshotDuringEdit,
        manualDuringEdit,
      ),
    ).size === 0,
  "Reusing an ID with different endpoints discards the old automatic route",
);
const automaticAfterUndo = computeEdgeRouting(
  { ...manualGraph, edges: [{ ...manualGraph.edges[0]!, routing: undefined }] },
  {
    previousMeta: readPreviousAutomaticRoutingMeta(
      {
        ...manualGraph,
        edges: [{ ...manualGraph.edges[0]!, routing: undefined }],
      },
      snapshotDuringEdit,
    ),
  },
);
expect(
  routingSignature(automaticAfterUndo) ===
    routingSignature(automaticBeforeManual),
  "undoing a manual bend should restore the automatic route from before the edit",
);

const simpleManual = computeEdgeRouting(manualGraph, { mode: "simple" });
const simpleAutomatic = computeEdgeRouting(
  { ...manualGraph, edges: [{ ...manualGraph.edges[0]!, routing: undefined }] },
  { mode: "simple" },
);
const simpleParallel = computeEdgeRouting(baseGraph, { mode: "simple" });
expect(
  simpleManual.get("manual")?.bowPx === 48 &&
    simpleAutomatic.get("manual")?.bowPx === 0,
  "disabled auto routing should keep manual curves and otherwise use straight edges",
);
{
  const bows = [...simpleParallel.values()].map((route) => route.bowPx);
  expect(
    new Set(bows).size === bows.length &&
      Math.abs(bows.reduce((sum, bow) => sum + bow, 0)) < 1e-9,
    "disabled auto routing should still fan parallel edges symmetrically around the straight line",
  );
}

const curvedMidpoint = edgeCurveMidpoint(
  { x: 0, y: 0 },
  { x: 200, y: 0 },
  { controlPointDistancesPx: [80], controlPointWeights: [0.5] },
);
expect(
  curvedMidpoint.y === 40,
  "label anchors should use the actual curve midpoint",
);

const pointerBow = edgeBendFromRenderedPointer(
  { sourceX: 0, sourceY: 0, targetX: 200, targetY: 0 },
  { x: 100, y: 60 },
  2,
);
expect(
  pointerBow.bowPx === 60,
  "bend handle pointer distance should account for zoom and the quadratic midpoint",
);
const pointerBend = edgeBendFromRenderedPointer(
  { sourceX: 0, sourceY: 0, targetX: 200, targetY: 0 },
  { x: 120, y: 60 },
  2,
);
expect(
  pointerBend.bowPx === 60.6 && pointerBend.bowT === 0.6,
  "bend control point should sit above the pointer and pass through it",
);
expect(
  edgeBendFromRenderedPointer(
    { sourceX: 0, sourceY: 0, targetX: 200, targetY: 0 },
    { x: 10, y: 20 },
    1,
  ).bowT === 0.05,
  "bend position should be clamped near the endpoints",
);

verifyManualRoutingHistoryAndStorage();

function verifyManualRoutingHistoryAndStorage() {
  const store = createStore();
  store.set(syncExternalGraphAtom, manualGraph);
  store.set(
    executeCommandAtom,
    updateEdgeCommand("manual", { routing: { bowPx: -72 } }),
  );

  expect(
    store.get(historyAtom).length === 1 &&
      store.get(graphAtom).edges[0]?.routing?.bowPx === -72,
    "committing a handle drag should create one undoable command",
  );

  store.set(undoAtom);
  expect(
    store.get(graphAtom).edges[0]?.routing?.bowPx === 48,
    "undo should restore the previous manual curve",
  );

  store.set(redoAtom);
  expect(
    store.get(graphAtom).edges[0]?.routing?.bowPx === -72,
    "redo should restore the committed manual curve",
  );

  const serialized = serializeStoredGraphForWrite(store.get(graphAtom));
  const restored = serialized ? parseStoredGraph(serialized) : null;
  expect(
    restored?.edges[0]?.routing?.bowPx === -72,
    "manual routing should survive storage serialization and reload",
  );

  store.set(
    executeCommandAtom,
    updateEdgeCommand("manual", { routing: undefined }),
  );
  expect(
    store.get(graphAtom).edges[0]?.routing == null,
    "returning to automatic routing should remove the manual override",
  );
  store.set(undoAtom);
  expect(
    store.get(graphAtom).edges[0]?.routing?.bowPx === -72,
    "undo should restore a reset manual route",
  );
}

finish();

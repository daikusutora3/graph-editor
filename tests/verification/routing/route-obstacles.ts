import { defaultGraphSettings } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { normalizeDegrees } from "@/features/graph-editor/core/layout/edge-routing-loops";
import { computeEdgeRouting } from "@/features/graph-editor/core/layout/edge-routing";
import { createVerification } from "../assertions";
import {
  obstructedGraph,
  graphFixture,
  routeMeta,
  routingSignature,
} from "../../fixtures/route-examples";

const { expect, finish } = createVerification("Route obstacles");

const crossingAtSampleBoundary: GraphModel = {
  ...graphFixture([
    { id: "ab", source: "a", target: "b" },
    { id: "cd", source: "c", target: "d" },
  ]),
  nodes: [
    { id: "a", label: "A", order: 0, x: -130, y: 0 },
    { id: "b", label: "B", order: 1, x: 130, y: 0 },
    { id: "c", label: "C", order: 2, x: -100, y: -104 },
    { id: "d", label: "D", order: 3, x: 100, y: 136 },
  ],
};
expect(
  computeEdgeRouting(crossingAtSampleBoundary).get("ab")?.bowPx === 0,
  "a crossing on a curve-sampling boundary must not introduce a bend when the crossing count is unchanged",
);

const obstructedLoopGraph: GraphModel = {
  ...graphFixture([{ id: "loop", source: "a", target: "a" }]),
  nodes: [
    { id: "a", label: "A", order: 0, x: 0, y: 0 },
    { id: "b", label: "B", order: 1, x: 50, y: -50 },
  ],
  settings: {
    ...defaultGraphSettings,
    allowSelfLoops: true,
    autoEdgeRouting: true,
  },
};
const loopDirection =
  computeEdgeRouting(obstructedLoopGraph).get("loop")?.loopDirectionDeg;
const renderedLoopAngle = (((loopDirection ?? 0) - 90) * Math.PI) / 180;
expect(
  loopDirection != null &&
    Math.cos(renderedLoopAngle) * 50 + Math.sin(renderedLoopAngle) * -50 <=
      0.000001,
  "automatic routing should point the rendered self-loop away from the nearby node",
);
for (const count of [2, 3, 4, 10]) {
  const graph: GraphModel = {
    ...obstructedLoopGraph,
    nodes: [obstructedLoopGraph.nodes[0]],
    edges: Array.from({ length: count }, (_, index) => ({
      id: `loop-${index}`,
      source: "a",
      target: "a",
    })),
  };
  const routes = computeEdgeRouting(graph);
  const first = routes.get("loop-0")!;
  const second = routes.get("loop-1")!;
  expect(
    Math.abs(
      normalizeDegrees(second.loopDirectionDeg - first.loopDirectionDeg),
    ) >=
      360 / count - 1 &&
      [...routes.values()].every((route) => route.loopSweepDeg < 360 / count),
    `${count} automatic self-loops should occupy separate angular sectors`,
  );
  expect(
    routingSignature(routes) === routingSignature(computeEdgeRouting(graph)),
    "self-loop placement should remain deterministic",
  );
  if (count === 2) {
    const obstructed = {
      ...graph,
      nodes: [
        graph.nodes[0],
        { ...obstructedLoopGraph.nodes[1], x: -50, y: -50 },
      ],
    };
    const moved = computeEdgeRouting(obstructed);
    expect(
      moved.get("loop-0")!.loopDirectionDeg !== first.loopDirectionDeg,
      "a pair of loops should rotate away from a nearby node",
    );
    expect(
      Math.abs(
        normalizeDegrees(
          moved.get("loop-1")!.loopDirectionDeg -
            moved.get("loop-0")!.loopDirectionDeg,
        ),
      ) === 180,
      "node avoidance should preserve opposite directions for two loops",
    );
    graph.edges[0].routing = { loopDirectionDeg: 90, loopSweepDeg: 60 };
    const manual = computeEdgeRouting(graph).get("loop-0")!;
    expect(
      manual.loopDirectionDeg === 90 && manual.loopSweepDeg === 60,
      "explicit manual loop routing should remain unchanged",
    );
    graph.settings.autoEdgeRouting = false;
    graph.edges[0].routing = undefined;
    expect(
      computeEdgeRouting(graph).get("loop-0")!.loopSweepDeg === 70,
      "disabled automatic routing should preserve the existing simple layout",
    );
  }
}

const curvedCrossingGraph: GraphModel = {
  ...graphFixture([]),
  nodes: [
    { id: "a", label: "A", order: 0, x: -100, y: 0 },
    { id: "b", label: "B", order: 1, x: 100, y: 0 },
    { id: "c", label: "C", order: 2, x: -70, y: 30 },
    { id: "d", label: "D", order: 3, x: 70, y: 30 },
  ],
  edges: [
    {
      id: "curved",
      source: "a",
      target: "b",
      routing: { bowPx: 100 },
    },
    { id: "candidate", source: "c", target: "d" },
  ],
};
expect(
  computeEdgeRouting(curvedCrossingGraph).get("candidate")?.bowPx === 0,
  "an ordinary crossing with a manual curve should keep a clear automatic edge straight",
);

const automaticCrossingGraph: GraphModel = {
  ...curvedCrossingGraph,
  edges: [
    curvedCrossingGraph.edges[1]!,
    { ...curvedCrossingGraph.edges[0]!, routing: undefined },
  ],
};
const previousCrossingRoutes = new Map([["curved", routeMeta(100)]]);
expect(
  computeEdgeRouting(automaticCrossingGraph, {
    previousMeta: previousCrossingRoutes,
  }).get("candidate")?.bowPx === 0,
  "a recomputed edge should not bend to avoid another edge's stale curve",
);
const partiallyRoutedCrossing = computeEdgeRouting(automaticCrossingGraph, {
  previousMeta: previousCrossingRoutes,
  rerouteEdgeIds: new Set(["candidate"]),
});
expect(
  partiallyRoutedCrossing.get("candidate")?.bowPx === 0 &&
    partiallyRoutedCrossing.get("curved") ===
      previousCrossingRoutes.get("curved"),
  "partial rerouting should preserve a later curve while tolerating its ordinary crossing",
);
expect(
  [...partiallyRoutedCrossing.keys()].join(",") === "candidate,curved",
  "preserving obstacles should not change output edge order",
);
const pendingPartial = computeEdgeRouting(automaticCrossingGraph, {
  previousMeta: new Map([
    ...previousCrossingRoutes,
    ["candidate", { ...routeMeta(0), status: "pending" as const }],
  ]),
  rerouteEdgeIds: new Set(["candidate"]),
});
expect(
  pendingPartial.get("curved") === previousCrossingRoutes.get("curved"),
  "a pending active edge must not authorize simplifying an untouched group",
);
expect(
  computeEdgeRouting({
    ...curvedCrossingGraph,
    edges: curvedCrossingGraph.edges.toReversed(),
  }).get("candidate")?.bowPx === 0,
  "a later manual curve should stay exact without forcing an ordinary crossing detour",
);

const parallelCrossingGraph: GraphModel = {
  ...automaticCrossingGraph,
  edges: [
    automaticCrossingGraph.edges[0]!,
    { id: "curved-1", source: "a", target: "b" },
    { id: "curved-2", source: "a", target: "b" },
  ],
};
const previousParallelCrossings = new Map([
  ["curved-1", routeMeta(64)],
  ["curved-2", routeMeta(100)],
]);
expect(
  computeEdgeRouting(parallelCrossingGraph, {
    previousMeta: previousParallelCrossings,
    rerouteEdgeIds: new Set(["candidate", "curved-1"]),
  }).get("candidate")?.bowPx === 0,
  "rerouting one parallel edge should discard stale obstacles for its whole group",
);
expect(
  computeEdgeRouting(parallelCrossingGraph, {
    previousMeta: new Map([["curved-1", routeMeta(100)]]),
    rerouteEdgeIds: new Set(["candidate"]),
  }).get("candidate")?.bowPx === 0,
  "a group missing previous routes should be recomputed rather than preserved as obstacles",
);

const curvedLabelGraph: GraphModel = {
  ...curvedCrossingGraph,
  nodes: [
    { id: "a", label: "A", order: 0, x: -100, y: 0 },
    { id: "b", label: "B", order: 1, x: 100, y: 0 },
    { id: "c", label: "C", order: 2, x: -50, y: 0 },
    { id: "d", label: "D", order: 3, x: 50, y: 0 },
  ],
  edges: [
    {
      id: "curved",
      source: "a",
      target: "b",
      label: "x",
      routing: { bowPx: 100 },
    },
    { id: "candidate", source: "c", target: "d", label: "y" },
  ],
};
expect(
  computeEdgeRouting(curvedLabelGraph).get("candidate")?.bowPx === 0,
  "label collision scoring should use the curved edge midpoint instead of its endpoint midpoint",
);

for (const route of computeEdgeRouting(obstructedGraph).values()) {
  expect(
    [
      route.bowPx,
      route.loopDirectionDeg,
      route.loopSweepDeg,
      ...route.controlPointDistancesPx,
      ...route.controlPointWeights,
    ].every(Number.isFinite),
    "all routing outputs should be finite numbers",
  );
}

finish();

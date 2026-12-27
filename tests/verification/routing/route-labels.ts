import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphEdge,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import {
  edgeCurveMidpoint,
  createCurveNodeDistance,
  reverseEdgeCurve,
} from "@/features/graph-editor/core/layout/edge-route-geometry";
import { layoutLine } from "@/features/graph-editor/layouts/layout-basic";
import { createSampleGraph } from "@/features/graph-editor/samples/sample-graphs";
import {
  createEdgeRoutingCacheKey,
  createEdgeRoutingTask,
  computeEdgeRouting,
} from "@/features/graph-editor/core/layout/edge-routing";
import { horizontalPair } from "../../fixtures/editor-graph";
import { createVerification } from "../assertions";
import { canonicalSignature, routeMeta } from "../../fixtures/route-examples";
import { finishTask } from "../../fixtures/finish-task";

const { expect, finish } = createVerification("Route labels");

{
  const [source, target] = horizontalPair(0);
  const distance = createCurveNodeDistance(source, target, routeMeta(120));
  const obstacle = { ...source, measuredWidth: 48, measuredHeight: 48 };
  expect(
    distance(obstacle, 30) === 0 && distance({ ...obstacle }, 30) === 0,
    "coincident obstacles share the distance to a collapsed route",
  );
  obstacle.x += 45;
  expect(
    distance(obstacle, 30) === 30 && distance(obstacle) === 45,
    "a moved obstacle is measured again with the requested cap",
  );
  obstacle.measuredWidth = 108;
  expect(
    distance(obstacle) === 15,
    "the current horizontal span still applies off the shared point",
  );
}

for (const origin of [0, 999_999_000]) {
  const [source, target] = horizontalPair(240);
  const start = { ...source, x: origin, y: origin };
  const end = { ...target, x: origin + 240, y: origin };
  const straight = createCurveNodeDistance(start, end, routeMeta(0));
  const curved = createCurveNodeDistance(start, end, routeMeta(160));
  for (const offset of [29.999999, 30, 30.000001, 120]) {
    const obstacle = {
      ...start,
      x: origin + 120,
      y: origin + offset,
      measuredWidth: 88,
    };
    expect(
      straight(obstacle) === obstacle.y - origin &&
        straight(obstacle, 30) === Math.min(30, obstacle.y - origin),
      "the distance cap preserves strict clearance even at large coordinates",
    );
    const nearCurve = { ...obstacle, y: obstacle.y + 80 };
    const distance = curved(nearCurve);
    expect(
      distance < offset && curved(nearCurve, 30) === Math.min(30, distance),
      "curved piece bounds include subdivision error before skipping a near miss",
    );
  }
}

{
  const base: GraphModel = {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: [
      ...horizontalPair(400, ["", ""]),
      { id: "c", label: "", order: 2, x: 400, y: 60 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b" },
      { id: "ac", source: "a", target: "c" },
    ],
  };
  for (const label of ["1", "abcdefghij"]) {
    const graph = {
      ...base,
      edges: base.edges.map((edge) => ({ ...edge, label })),
    };
    expect(
      [...computeEdgeRouting(graph).values()].every(
        (route) => route.bowPx === 0,
      ),
      `vertically separated ${label} labels should keep straight edges`,
    );
  }
  const separatedNode = {
    ...base,
    nodes: [
      base.nodes[0]!,
      base.nodes[1]!,
      { id: "o", label: "", order: 2, x: 200, y: 40 },
    ],
    edges: [base.edges[0]!],
  };
  expect(
    computeEdgeRouting(separatedNode).get("ab")?.bowPx === 0,
    "a40px centre gap should not bend a line16px outside the vertex",
  );
  const penetratingNode = {
    ...separatedNode,
    nodes: separatedNode.nodes.map((node) =>
      node.id === "o" ? { ...node, y: 0 } : node,
    ),
  };
  const route = computeEdgeRouting(penetratingNode).get("ab")!;
  expect(
    route.bowPx !== 0 &&
      createCurveNodeDistance(
        penetratingNode.nodes[0]!,
        penetratingNode.nodes[1]!,
        route,
      )(penetratingNode.nodes[2]!) >= 30,
    "true vertex penetration should bend with visible clearance",
  );
  const reversedRoute = computeEdgeRouting({
    ...penetratingNode,
    edges: penetratingNode.edges.map((edge) => ({
      ...edge,
      source: edge.target,
      target: edge.source,
    })),
  }).get("ab")!;
  expect(
    JSON.stringify(reverseEdgeCurve(reversedRoute)) ===
      JSON.stringify({
        controlPointDistancesPx: route.controlPointDistancesPx,
        controlPointWeights: route.controlPointWeights,
      }),
    "reversing automatic endpoints should preserve the physical detour",
  );
}

{
  const labels: GraphModel = {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: [
      { id: "a", label: "", order: 0, x: -200, y: 0 },
      { id: "b", label: "", order: 1, x: 200, y: 0 },
      { id: "c", label: "", order: 2, x: 0, y: -200 },
      { id: "d", label: "", order: 3, x: 0, y: 200 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b", label: "1" },
      { id: "cd", source: "c", target: "d", label: "1" },
    ],
  };
  const routes = computeEdgeRouting(labels);
  const first = edgeCurveMidpoint(
    labels.nodes[0]!,
    labels.nodes[1]!,
    routes.get("ab")!,
  );
  const second = edgeCurveMidpoint(
    labels.nodes[2]!,
    labels.nodes[3]!,
    routes.get("cd")!,
  );
  expect(
    [...routes.values()].some((route) => route.bowPx !== 0) &&
      (Math.abs(first.x - second.x) >= 20 ||
        Math.abs(first.y - second.y) >= 26),
    "coincident visible labels should separate their actual backgrounds",
  );
  const unlabeled = {
    ...labels,
    edges: labels.edges.map((edge) => ({ ...edge, label: undefined })),
  };
  expect(
    [...computeEdgeRouting(unlabeled).values()].every(
      (route) => route.bowPx === 0,
    ),
    "the same crossing without labels should stay straight",
  );
  const retainedLabel: GraphModel = {
    ...labels,
    nodes: [
      { id: "a", label: "", order: 0, x: -250, y: 0 },
      { id: "b", label: "", order: 1, x: 250, y: 0 },
      { id: "c", label: "", order: 2, x: -200, y: 50 },
      { id: "d", label: "", order: 3, x: 200, y: 50 },
    ],
    edges: [
      { id: "candidate", source: "c", target: "d", label: "1" },
      { id: "retained", source: "a", target: "b", label: "2" },
    ],
  };
  const old = new Map([["retained", routeMeta(100)]]);
  const partial = computeEdgeRouting(retainedLabel, {
    previousMeta: old,
    rerouteEdgeIds: new Set(["candidate"]),
  });
  expect(
    partial.get("retained") === old.get("retained") &&
      partial.get("candidate")?.bowPx !== 0,
    "a later retained label must remain an actual obstacle during partial routing",
  );
}

{
  const minimal: GraphModel = {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: [
      { id: "n0", label: "", order: 0, x: 180, y: 360 },
      { id: "n1", label: "", order: 1, x: 180, y: 450 },
      { id: "n2", label: "", order: 2, x: 0, y: 540 },
      { id: "n3", label: "", order: 3, x: 360, y: 270 },
    ],
    edges: [
      { id: "e0", source: "n0", target: "n1", label: "1" },
      { id: "e1", source: "n2", target: "n3", label: "1" },
    ],
  };
  const random = createSampleGraph("randomConnected", {
    autoEdgeRouting: true,
    weighted: true,
    directed: true,
  });
  for (const graph of [
    minimal,
    random,
    createSampleGraph("bipartite", {
      autoEdgeRouting: true,
      weighted: true,
      directed: true,
    }),
    createSampleGraph("petersen", {
      autoEdgeRouting: true,
      weighted: true,
      directed: true,
    }),
  ]) {
    const initial = finishTask(createEdgeRoutingTask(graph));
    const signature = canonicalSignature(initial);
    expect(
      canonicalSignature(
        finishTask(
          createEdgeRoutingTask({ ...graph, edges: graph.edges.toReversed() }),
        ),
      ) === signature,
      "automatic singleton routes should not depend on edge array order",
    );
    expect(
      canonicalSignature(
        finishTask(createEdgeRoutingTask(graph, { previousMeta: initial })),
      ) === signature,
      "finished routes should remain stable on repeated calculation",
    );
    const line = {
      ...graph,
      nodes: graph.nodes.map((node) => ({
        ...node,
        ...layoutLine(graph)[node.id],
      })),
    };
    const lineRoutes = finishTask(
      createEdgeRoutingTask(line, { previousMeta: initial }),
    );
    expect(
      canonicalSignature(
        finishTask(createEdgeRoutingTask(graph, { previousMeta: lineRoutes })),
      ) === signature,
      "restoring coordinates should restore canonical automatic routes",
    );
  }
  const minimalRoutes = computeEdgeRouting(minimal);
  expect(
    minimalRoutes.get("e0")?.bowPx === 0 &&
      minimalRoutes.get("e1")?.bowPx !== 0,
    "label separation should bend the longer edge while preserving the short connection",
  );
  expect(
    computeEdgeRouting(random).get("e5")?.bowPx === 0,
    "final geometry should remove the random sample's obsolete e5detour",
  );
}

{
  const weightedParallel: GraphModel = {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: horizontalPair(400, ["", ""]),
    edges: [
      { id: "ab1", source: "a", target: "b", label: "1" },
      { id: "ab2", source: "a", target: "b", label: "2" },
    ],
  };
  const routes = computeEdgeRouting(weightedParallel);
  const anchors = weightedParallel.edges.map((edge) =>
    edgeCurveMidpoint(
      weightedParallel.nodes[0]!,
      weightedParallel.nodes[1]!,
      routes.get(edge.id)!,
    ),
  );
  expect(
    Math.abs(anchors[0]!.y - anchors[1]!.y) >= 26,
    "parallel labels should retain separate visible backgrounds",
  );
}

{
  for (const reversed of [false, true]) {
    for (const manualFirst of [false, true]) {
      for (const bowT of [0.2, 0.5, 0.8]) {
        for (const mode of ["quality", "parallel"] as const) {
          const manual: GraphEdge = {
            id: "manual",
            source: reversed ? "b" : "a",
            target: reversed ? "a" : "b",
            label: "1",
            routing: { bowPx: 64, bowT },
          };
          const automatic: GraphEdge = {
            id: "automatic",
            source: "a",
            target: "b",
            label: "2",
          };
          const graph: GraphModel = {
            ...createEmptyGraphModel({ allowMultiEdges: true }),
            nodes: horizontalPair(400, ["", ""]),
            edges: manualFirst ? [manual, automatic] : [automatic, manual],
          };
          const routes = computeEdgeRouting(graph, { mode });
          const fixed = routes.get("manual")!;
          expect(
            fixed.bowPx === 64 &&
              fixed.controlPointDistancesPx[0] === 64 &&
              fixed.controlPointWeights[0] === bowT,
            "mixed parallel routing must preserve the exact manual bow and weight",
          );
          const manualAnchor = edgeCurveMidpoint(
            graph.nodes[reversed ? 1 : 0]!,
            graph.nodes[reversed ? 0 : 1]!,
            fixed,
          );
          const automaticAnchor = edgeCurveMidpoint(
            graph.nodes[0]!,
            graph.nodes[1]!,
            routes.get("automatic")!,
          );
          expect(
            Math.abs(manualAnchor.x - automaticAnchor.x) >= 28 ||
              Math.abs(manualAnchor.y - automaticAnchor.y) >= 28,
            "mixed manual and automatic parallel labels must have separate actual backgrounds, in both edge orders and directions",
          );
          expect(
            routes.get("automatic")?.bowPx === 0,
            "a clear automatic sibling should stay straight beside a fixed manual bow regardless of order or direction",
          );
        }
      }
    }
  }
}

{
  const horizontal: GraphModel = {
    ...createEmptyGraphModel({ allowMultiEdges: true }),
    nodes: horizontalPair(400, ["", ""]),
    edges: ["1", "2"].map((id) => ({
      id,
      source: "a",
      target: "b",
      label: "long label abcdefghijklmnop",
    })),
  };
  const vertical = {
    ...horizontal,
    nodes: [horizontal.nodes[0]!, { ...horizontal.nodes[1]!, x: 0, y: 400 }],
  };
  for (const mode of ["simple", "parallel"] as const) {
    expect(
      createEdgeRoutingCacheKey(horizontal, { mode }) !==
        createEdgeRoutingCacheKey(vertical, { mode }),
      "non-quality parallel label spacing must invalidate its cache when endpoints move",
    );
    expect(
      computeEdgeRouting(horizontal, { mode }).get("1")?.bowPx !==
        computeEdgeRouting(vertical, { mode }).get("1")?.bowPx,
      "labelled parallel lanes must follow the current chord direction",
    );
  }
}

finish();

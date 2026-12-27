import { mock } from "bun:test";
import { runTask } from "@/features/graph-editor/compute/run-in-slices";
import * as collisions from "@/features/graph-editor/core/layout/edge-routing-collisions.ts";
import { createVerification } from "../assertions";
import { parallelRoutingFixture } from "../../fixtures/parallel-routing";

const { expect, finish } = createVerification("Routing collision reuse");
const original = collisions.countCurveNodeCollisions;
let calls = 0;
const modulePath =
  "../../../features/graph-editor/core/layout/edge-routing-collisions.ts";
mock.module(modulePath, () => ({
  ...collisions,
  countCurveNodeCollisions: (...args) => {
    calls++;
    return original(...args);
  },
}));
const { createEdgeRoutingTask } =
  await import("@/features/graph-editor/core/layout/edge-routing.ts");
try {
  for (const reverse of [false, true]) {
    const graph = parallelRoutingFixture(4);
    for (const [index, edge] of graph.edges.entries()) {
      if (!reverse) {
        edge.source = "a";
        edge.target = "b";
      }
      edge.label = String(index);
    }
    calls = 0;
    const routes = runTask(createEdgeRoutingTask(graph, { mode: "quality" }));
    expect(
      calls > 0 && calls <= 36,
      "parallel avoidance reuses the initial and winning scores instead of the former 44 collision scans",
    );
    const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    const expectedBows = [-180, -124, 112, -12];
    for (const [index, edge] of graph.edges.entries()) {
      const route = routes.get(edge.id);
      const count = original(
        route,
        edge,
        nodes.get(edge.source),
        nodes.get(edge.target),
        graph.nodes,
      );
      expect(
        route.status === (count ? "unresolved" : "ready") &&
          route.bowPx === expectedBows[index] * (reverse && index % 2 ? -1 : 1),
        "yielded candidate selection preserves the clamped route, reverse orientation and actual final collision status",
      );
    }
  }
} finally {
  mock.module(modulePath, () => ({
    ...collisions,
    countCurveNodeCollisions: original,
  }));
}
finish();

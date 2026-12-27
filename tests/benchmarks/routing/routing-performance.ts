import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import { withMeasuredNodeGeometry } from "@/features/graph-editor/adapters/browser/node-geometry";
import { computeCytoscapeEdgeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { gridCycleGraph, gridLoopGraph } from "../../fixtures/cycle-graphs";
import {
  computeEdgeRouting,
  createEdgeRoutingTask,
} from "@/features/graph-editor/core/layout/edge-routing";
import { exportGraph } from "@/features/graph-editor/io/export-graph";

const iterations = 5;
const { measure, measureSliced, metrics } = createMeasurements(iterations);
for (const [name, nodeCount, edgeCount, longLabels] of [
  ["small", 20, 30, false],
  ["long labels / parallel", 100, 500, true],
  ["limits / parallel", 1000, 5000, false],
] as const) {
  const graph = gridCycleGraph(nodeCount, edgeCount, { longLabels });
  const previousMeta = computeEdgeRouting(graph, { mode: "quality" });
  const moved = {
    ...graph,
    nodes: graph.nodes.map((node, index) =>
      index === 0 ? { ...node, x: node.x + 17 } : node,
    ),
  };
  const measured = withMeasuredNodeGeometry(graph);
  const measuredMoved = withMeasuredNodeGeometry(moved);
  const measuredPrevious = computeCytoscapeEdgeRoutingMeta(graph, {
    mode: "quality",
  });

  measure(`${name}: core initial`, () =>
    computeEdgeRouting(graph, { mode: "quality" }),
  );
  measure(`${name}: core drag`, () =>
    computeEdgeRouting(moved, { mode: "quality", previousMeta }),
  );
  measure(`${name}: measured initial`, () =>
    computeCytoscapeEdgeRoutingMeta(graph, { mode: "quality" }),
  );
  measure(`${name}: measured drag`, () =>
    computeCytoscapeEdgeRoutingMeta(moved, {
      mode: "quality",
      previousMeta: measuredPrevious,
    }),
  );
  measureSliced(`${name}: measured initial sliced`, () =>
    createEdgeRoutingTask(measured, { mode: "quality" }),
  );
  measureSliced(`${name}: measured drag sliced`, () =>
    createEdgeRoutingTask(measuredMoved, {
      mode: "quality",
      previousMeta: measuredPrevious,
    }),
  );
  measure(`${name}: TikZ export`, () => exportGraph(graph, "tikz"));
}

for (const [name, spacing, longLabels] of [
  ["loops / grid", 90, false],
  ["loops / collapsed", 0, false],
  ["loops / compact long labels", 2, true],
] as const) {
  const graph = gridLoopGraph(600, { spacing, longLabels });
  measure(`${name}: core initial`, () =>
    computeEdgeRouting(graph, { mode: "quality" }),
  );
  measureSliced(`${name}: core initial sliced`, () =>
    createEdgeRoutingTask(graph, { mode: "quality" }),
  );
}

reportMetrics({ iterations, sliceMs: SLICE_MS, metrics });

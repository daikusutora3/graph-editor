import { pathToFileURL } from "node:url";
import cytoscape from "cytoscape";

import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { computeCytoscapeEdgeRoutingMeta } from "@/features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { outputSignature } from "../../fixtures/signatures";
import { createCytoscapeRoutingTask } from "@/tests/fixtures/cytoscape-routing";
import { routingGrid } from "../../fixtures/routing-benchmarks";
import { upperMedian } from "../statistics";
import { reportMetrics } from "../report";
import { argument } from "../cli";

const ITERATIONS = 5;
type Metric = {
  name: string;
  firstStepMedianMs: number;
  medianMs: number;
  maxSliceMs: number;
  signature: string;
};
const metrics: Metric[] = [];
const referencePath = argument("--reference");
const reference = referencePath
  ? ((await import(pathToFileURL(referencePath).href)) as {
      createCytoscapeRoutingTask: typeof createCytoscapeRoutingTask;
    })
  : undefined;
const createTask =
  reference?.createCytoscapeRoutingTask ?? createCytoscapeRoutingTask;

for (const longLabels of [false, true]) {
  const graph = routingGrid(longLabels);
  let previousMeta = computeCytoscapeEdgeRoutingMeta(graph, {
    mode: "quality",
  });
  for (let pass = 0; pass < 100; pass++) {
    const pending = new Set(
      [...previousMeta]
        .filter(([, route]) => route.status === "pending")
        .map(([id]) => id),
    );
    if (pending.size === 0) break;
    previousMeta = computeCytoscapeEdgeRoutingMeta(graph, {
      mode: "quality",
      previousMeta,
      rerouteEdgeIds: pending,
    });
  }
  if (
    [...previousMeta.values()].some(
      (route) => route.status !== "ready" || route.bowPx !== 0,
    )
  )
    throw new Error(
      "Interactive benchmark needs settled straight quality routes",
    );

  const cy = cytoscape({
    headless: true,
    elements: graphModelToCytoscapeElements(graph, {
      edgeRoutingMeta: previousMeta,
    }),
    layout: { name: "preset" },
  });
  try {
    const movedNodeIds = new Set(graph.nodes.slice(500).map((node) => node.id));
    for (const id of movedNodeIds) {
      const node = cy.getElementById(id);
      const position = node.position();
      node.position({ x: position.x + 20, y: position.y + 20 });
    }
    const totals: number[] = [];
    const firstSteps: number[] = [];
    const slices: number[] = [];
    let signature = "";
    for (let iteration = 0; iteration <= ITERATIONS; iteration++) {
      const task = createTask(
        cy,
        graph,
        { mode: "quality" },
        { movedNodeIds, previousMeta },
      );
      let total = 0;
      let first = true;
      while (true) {
        const start = performance.now();
        let step = task.next();
        if (first && iteration > 0) firstSteps.push(performance.now() - start);
        first = false;
        while (!step.done && performance.now() - start < SLICE_MS)
          step = task.next();
        const elapsed = performance.now() - start;
        total += elapsed;
        if (iteration > 0) slices.push(elapsed);
        if (step.done) {
          signature = outputSignature(step.value);
          break;
        }
      }
      if (iteration > 0) totals.push(total);
    }
    metrics.push({
      name: `1000 nodes / 400 edges / 500 dragged${longLabels ? " / long labels" : ""}`,
      firstStepMedianMs: upperMedian(firstSteps),
      medianMs: upperMedian(totals),
      maxSliceMs: Math.max(...slices),
      signature,
    });
  } finally {
    cy.destroy();
  }
}

reportMetrics(metrics);

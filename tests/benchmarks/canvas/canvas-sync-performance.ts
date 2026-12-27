import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import type { ElementDefinition } from "cytoscape";

import { syncCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-elements-sync";
import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { refreshCytoscapeGeometry } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { withCytoscapeBatch } from "@/features/graph-editor/adapters/cytoscape/cytoscape-batch";
import { gridCycleGraph } from "../../fixtures/cycle-graphs";
import { defaultEdgeRoutingMeta } from "@/features/graph-editor/core/layout/edge-routing";
import { outputSignature } from "../../fixtures/signatures";
import {
  createCalculationCanvas,
  elementSyncCounts,
} from "../../fixtures/calculation-canvas";
import { argument } from "../cli";
import { saveReport } from "../report";
import { upperMedian } from "../statistics";

const referencePath = argument("--reference");
const reference: typeof syncCytoscapeElements | undefined = referencePath
  ? (await import(pathToFileURL(referencePath).href)).syncCytoscapeElements
  : undefined;
const iterations = Number(argument("--iterations") ?? 15);
const reports = [];

for (const [name, graph] of [
  ["reversed parallel 200", gridCycleGraph(2, 200)],
  ["reversed parallel 1000", gridCycleGraph(2, 1000)],
  ["sparse parallel 1000/5000", gridCycleGraph(1000, 5000)],
] as const) {
  const definitions = graphModelToCytoscapeElements(graph, {
    edgeRoutingMeta: new Map(
      graph.edges.map((edge) => [edge.id, defaultEdgeRoutingMeta]),
    ),
  });
  for (const [operation, next] of [
    ["unchanged", definitions],
    [
      "remove half of edges",
      definitions.filter(
        (definition) =>
          definition.group === "nodes" ||
          Number(String(definition.data.id).slice(1)) % 2 === 1,
      ),
    ],
    ["remove every edge", definitions.filter((item) => item.group === "nodes")],
    ["reset graph", []],
  ] as const) {
    const timings = { reference: [] as number[], current: [] as number[] };
    let signature: string | undefined;
    for (let iteration = 0; iteration < iterations + 5; iteration++) {
      const implementations = reference
        ? iteration % 2
          ? ([
              ["current", syncCytoscapeElements],
              ["reference", reference],
            ] as const)
          : ([
              ["reference", reference],
              ["current", syncCytoscapeElements],
            ] as const)
        : ([["current", syncCytoscapeElements]] as const);
      for (const [version, synchronize] of implementations) {
        const { cy } = createCalculationCanvas(graph);
        try {
          const start = performance.now();
          const result = withCytoscapeBatch(cy, () =>
            synchronize(cy, next as ElementDefinition[]),
          );
          refreshCytoscapeGeometry(result.changedElements);
          const elapsed = performance.now() - start;
          const currentSignature = outputSignature({
            counts: elementSyncCounts(result),
            elements: cy.elements().jsons(),
            bounds: cy.elements().boundingBox(),
          });
          signature ??= currentSignature;
          assert.equal(
            currentSignature,
            signature,
            `${name}, ${operation}: exact element order, data and final bounds`,
          );
          if (iteration >= 5) timings[version].push(elapsed);
        } finally {
          cy.destroy();
        }
      }
    }
    const currentMs = upperMedian(timings.current);
    const referenceMs = reference ? upperMedian(timings.reference) : undefined;
    const report = {
      name,
      operation,
      currentMedianMs: currentMs,
      referenceMedianMs: referenceMs,
      speedup: referenceMs === undefined ? undefined : referenceMs / currentMs,
      signature,
    };
    reports.push(report);
    console.log(JSON.stringify(report));
  }
}

saveReport({ iterations, reports });

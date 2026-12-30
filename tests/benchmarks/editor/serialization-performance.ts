import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { lineCycleGraph } from "../../fixtures/cycle-graphs";
import {
  setSelectionColorsCommand,
  updateEdgeCommand,
  updateNodeCommand,
} from "@/features/graph-editor/core/graph/graph-intents";
import * as currentJson from "@/features/graph-editor/core/graph/graph-json";
import * as currentTransaction from "@/features/graph-editor/core/graph/graph-transaction";
import * as currentPatch from "@/features/graph-editor/core/graph/graph-patch";
import { createFullSelection } from "@/features/graph-editor/shell/state/editor-selection";
import { sha256 } from "../../fixtures/signatures";
import { upperMedian, upperPercentile } from "../statistics";
import { argument } from "../cli";
import { runAlternatingPair } from "../measurements";
import { printReport } from "../report";

const root = argument("--reference-root");
if (!root) throw new Error("Pass --reference-root <unchanged source tree>");
const loadReference = (file: string) =>
  import(
    pathToFileURL(resolve(root, "features/graph-editor/core/graph", file)).href
  );
const referenceJson = (await loadReference(
  "graph-json.ts",
)) as typeof currentJson;
const referenceTransaction = (await loadReference(
  "graph-transaction.ts",
)) as typeof currentTransaction;
const referencePatch = (await loadReference(
  "graph-patch.ts",
)) as typeof currentPatch;
const report = [];
for (const [name, count, edgeCount, label, styled] of [
  ["small", 20, 30, "node", false],
  ["limits", 1000, 5000, "node", false],
  ["limits long labels", 1000, 5000, "長".repeat(256), false],
  ["limits manual routing", 1000, 5000, "node", true],
] as const) {
  const graph = lineCycleGraph(count, edgeCount, { spacing: 80, label });
  graph.settings.directed = true;
  graph.settings.weighted = styled;
  if (styled) {
    for (const node of graph.nodes) node.color = "blue";
    for (const [index, edge] of graph.edges.entries()) {
      edge.weight = "3";
      edge.color = "red";
      edge.routing = { bowPx: (index % 360) - 180, bowT: 0.5 };
    }
  }

  const raw = referenceJson.serializeGraphModel(graph);
  assert.equal(currentJson.serializeGraphModel(graph), raw);
  const command = updateNodeCommand("n0", { x: 17 });
  const edgeCommand = updateEdgeCommand("e0", { label: "changed" });
  const colorCommand = setSelectionColorsCommand({
    ...createFullSelection(graph),
    nodeColor: "green",
    edgeColor: "green",
  });
  const patch = { nodes: { put: [{ ...graph.nodes[0]!, x: 17 }] } };
  for (const [operation, reference, candidate] of [
    [
      "parse",
      () => referenceJson.parseGraphModelJson(raw),
      () => currentJson.parseGraphModelJson(raw),
    ],
    [
      "serialize",
      () => referenceJson.serializeGraphModel(graph),
      () => currentJson.serializeGraphModel(graph),
    ],
    [
      "transaction",
      () => referenceTransaction.prepareGraphTransaction(graph, command, 0),
      () => currentTransaction.prepareGraphTransaction(graph, command, 0),
    ],
    [
      "edge edit",
      () => referenceTransaction.prepareGraphTransaction(graph, edgeCommand, 0),
      () => currentTransaction.prepareGraphTransaction(graph, edgeCommand, 0),
    ],
    [
      "recolor all",
      () =>
        referenceTransaction.prepareGraphTransaction(graph, colorCommand, 0),
      () => currentTransaction.prepareGraphTransaction(graph, colorCommand, 0),
    ],
    [
      "history patch",
      () => referencePatch.prepareGraphPatch(graph, patch),
      () => currentPatch.prepareGraphPatch(graph, patch),
    ],
  ] as const) {
    const before: number[] = [],
      after: number[] = [];
    const expected = JSON.stringify(reference());
    assert.equal(JSON.stringify(candidate()), expected, `${name} ${operation}`);
    for (let pass = 0; pass < 45; pass++) {
      const run = (callback: () => unknown, times: number[]) => {
        const start = performance.now();
        callback();
        const elapsed = performance.now() - start;
        if (pass >= 10) times.push(elapsed);
      };
      runAlternatingPair(
        pass,
        () => run(reference, before),
        () => run(candidate, after),
      );
    }
    const baselineMedianMs = upperMedian(before),
      candidateMedianMs = upperMedian(after);
    report.push({
      name,
      operation,
      baselineMedianMs,
      candidateMedianMs,
      speedup: baselineMedianMs / candidateMedianMs,
      baselineP95Ms: upperPercentile(before, 0.95),
      candidateP95Ms: upperPercentile(after, 0.95),
      samples: after.length,
      signature: sha256(expected),
      sameOutput: true,
    });
  }
}
printReport(report);

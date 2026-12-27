import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import { pathToFileURL } from "node:url";

import { layoutPath } from "../../fixtures/layout-topology";
import {
  createManualLayoutCommand,
  createManualLayoutTask,
} from "@/features/graph-editor/layouts/manual-layouts";
import { argument } from "../cli";

const iterations = 5;
const { measure, measureSliced, metrics } = createMeasurements(iterations);
const referencePath = argument("--reference");
const reference = referencePath
  ? ((await import(pathToFileURL(referencePath).href)) as {
      createManualLayoutCommand: typeof createManualLayoutCommand;
    })
  : undefined;
const command =
  reference?.createManualLayoutCommand ?? createManualLayoutCommand;

for (const [name, nodeCount, longLabels, kind] of [
  ["force 100", 100, false, "force"],
  ["force 200", 200, false, "force"],
  ["force 300", 300, false, "force"],
  ["force 300 long labels", 300, true, "force"],
  ["grid 1000 long labels", 1000, true, "grid"],
  ["bfs 1000 long labels", 1000, true, "bfs"],
  ["dag 1000 long labels", 1000, true, "dagLayer"],
] as const) {
  const graph = layoutPath(nodeCount);
  graph.settings.directed = true;
  if (longLabels) {
    for (const node of graph.nodes) node.label = "長いラベル".repeat(20);
  }
  measure(name, () => command(graph, kind));

  if (!reference)
    measureSliced(`${name} sliced`, () => createManualLayoutTask(graph, kind));
}

if (reportMetrics({ iterations, sliceMs: SLICE_MS, metrics }).changed)
  process.exitCode = 1;

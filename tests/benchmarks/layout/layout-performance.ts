import { SLICE_MS } from "@/features/graph-editor/compute/run-in-slices";
import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import { pathToFileURL } from "node:url";

import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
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
  const graph = fixture(nodeCount, longLabels);
  measure(name, () => command(graph, kind));

  if (!reference)
    measureSliced(`${name} sliced`, () => createManualLayoutTask(graph, kind));
}

if (reportMetrics({ iterations, sliceMs: SLICE_MS, metrics }).changed)
  process.exitCode = 1;

function fixture(nodeCount: number, longLabels: boolean): GraphModel {
  return {
    ...createEmptyGraphModel({ directed: true }),
    nodes: Array.from({ length: nodeCount }, (_, index) => ({
      id: `n${index}`,
      order: index,
      label: longLabels ? "長いラベル".repeat(20) : String(index),
      x: index * 20,
      y: 0,
    })),
    edges: Array.from({ length: nodeCount - 1 }, (_, index) => ({
      id: `e${index}`,
      source: `n${index}`,
      target: `n${index + 1}`,
    })),
  };
}

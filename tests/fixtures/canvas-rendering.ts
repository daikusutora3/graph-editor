import assert from "node:assert/strict";
import type { createRenderedHitboxReader } from "@/features/graph-editor/adapters/cytoscape/rendered-hitbox-reader";
import type { Core } from "cytoscape";
import {
  readNodeHitboxes,
  readEdgeLabelHitboxes,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { cycleEdges, gridNodes } from "./cycle-graphs";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { horizontalPair } from "./editor-graph";

export function canvasGraph(): GraphModel {
  return {
    ...createEmptyGraphModel(),
    nodes: [
      ...horizontalPair(300),
      { id: "c", label: "C", order: 2, x: 150, y: 250 },
      { id: "d", label: "D", order: 3, x: 700, y: 0 },
      { id: "e", label: "E", order: 4, x: 1000, y: 0 },
    ],
    edges: [
      { id: "ab", source: "a", target: "b", label: "1" },
      { id: "ac", source: "a", target: "c", label: "abcdefghij" },
      { id: "de", source: "d", target: "e", label: "1" },
    ],
  };
}

export function readFullHitboxes(cy: Core, graph: GraphModel) {
  return {
    nodes: readNodeHitboxes(cy, graph),
    edges: readEdgeLabelHitboxes(cy, graph),
  };
}

export function checkIncrementalHitboxes(
  cy: Core,
  reader: ReturnType<typeof createRenderedHitboxReader>,
  graph: GraphModel,
  message: string,
) {
  const snapshot = reader.read(graph, true);
  assert.deepEqual(snapshot, readFullHitboxes(cy, graph), message);
  return snapshot;
}

export function* hitboxBenchmarkCases() {
  for (const [nodeCount, edgeCount] of [
    [100, 400],
    [1000, 5000],
  ] as const) {
    const graph = {
      ...createEmptyGraphModel({ weighted: true, allowMultiEdges: true }),
      nodes: gridNodes(nodeCount),
      edges: cycleEdges(nodeCount, edgeCount, "1"),
    };
    yield { nodeCount, edgeCount, graph };
  }
}

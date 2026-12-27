import assert from "node:assert/strict";
import { createRenderedHitboxReader } from "@/features/graph-editor/adapters/cytoscape/rendered-hitbox-reader";
import type { Core } from "cytoscape";
import {
  readNodeHitboxes,
  readEdgeLabelHitboxes,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { cycleEdges, gridNodes } from "./cycle-graphs";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createCalculationCanvas } from "./calculation-canvas";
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

export function createHitboxCanvas(graph: GraphModel) {
  // Register cleanup first so a failed reader setup still destroys the canvas.
  using setup = new DisposableStack();
  const { cy, renderer } = setup.use(createCalculationCanvas(graph));
  const reader = createRenderedHitboxReader(cy);
  setup.defer(() => reader.dispose());
  const cleanup = setup.move();
  return {
    cy,
    renderer,
    reader,
    check(current: GraphModel, message: string) {
      const snapshot = reader.read(current, true);
      assert.deepEqual(snapshot, readFullHitboxes(cy, current), message);
      return snapshot;
    },
    [Symbol.dispose]() {
      cleanup.dispose();
    },
  };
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

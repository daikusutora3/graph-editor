import {
  readRangeSelectionPreview,
  type RangeSelectionBox,
} from "@/features/graph-editor/canvas/range-selection-preview-geometry";
import { indexedEdge } from "../../fixtures/indexed-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { gridNodes } from "../../fixtures/cycle-graphs";
import {
  pannedViewports,
  readRangeSelectionPreviewReference,
} from "../../fixtures/range-selection-preview-reference";
import { waitForCanvasPaint, withBenchmarkCanvas } from "./benchmark-canvas";
import { median } from "../statistics";

export async function runRangeSelectionPreviewBenchmark() {
  const graph = {
    ...createEmptyGraphModel({ allowMultiEdges: true, allowSelfLoops: true }),
    nodes: gridNodes(1000),
    edges: Array.from({ length: 5000 }, (_, index) => {
      const source = index % 1000;
      const target = index % 23 === 0 ? source : (source + 1) % 1000;
      const edge = indexedEdge(index, source, target);
      if (index % 5 === 0) edge.routing = { bowPx: 40, bowT: 0.5 };
      return edge;
    }),
  };
  return withBenchmarkCanvas(graph, async (cy) => {
    cy.edges().slice(1, 5).style({
      "curve-style": "segments",
      "segment-distances": "40",
      "segment-weights": "0.5",
    });
    const boxes: Record<string, RangeSelectionBox> = {
      small: { x1: 0, y1: 0, x2: 200, y2: 200 },
      enclosing: { x1: -1000, y1: -1000, x2: 5000, y2: 5000 },
    };
    const filters = ["all", "nodes", "edges"] as const;
    const signature = (result: ReturnType<typeof readRangeSelectionPreview>) =>
      JSON.stringify([[...result.nodeIds], [...result.edgeIds]]);
    for (const viewport of [
      ...pannedViewports,
      { zoom: 0.75, pan: { x: 200, y: 150 } },
    ]) {
      cy.zoom(viewport.zoom);
      cy.pan(viewport.pan);
      for (const box of Object.values(boxes))
        for (const filter of filters) {
          const before = readRangeSelectionPreviewReference(cy, box, filter);
          const after = readRangeSelectionPreview(cy, box, filter);
          if (signature(before) !== signature(after))
            throw new Error(
              `Viewport ${JSON.stringify(viewport)} changed ${filter} preview ids`,
            );
        }
    }
    cy.zoom(1);
    cy.pan({ x: 0, y: 0 });
    await waitForCanvasPaint();
    const metrics = [];
    for (const [name, box] of Object.entries(boxes)) {
      for (const filter of filters) {
        const before: number[] = [];
        const after: number[] = [];
        const expected = signature(
          readRangeSelectionPreviewReference(cy, box, filter),
        );
        for (let index = 0; index < 35; index++) {
          const samples =
            index % 2
              ? ([
                  [readRangeSelectionPreview, after],
                  [readRangeSelectionPreviewReference, before],
                ] as const)
              : ([
                  [readRangeSelectionPreviewReference, before],
                  [readRangeSelectionPreview, after],
                ] as const);
          for (const [read, times] of samples) {
            const start = performance.now();
            const result = read(cy, box, filter);
            const elapsed = performance.now() - start;
            if (signature(result) !== expected)
              throw new Error(`${name}/${filter} changed preview ids`);
            if (index >= 5) times.push(elapsed);
          }
        }
        const counts = () => ({
          source: 0,
          target: 0,
          controls: 0,
          segments: 0,
          modelControls: 0,
          modelSegments: 0,
        });
        const previousCalls = counts();
        const currentCalls = counts();
        let activeCalls = previousCalls;
        const restore: (() => void)[] = [];
        const getters = {
          renderedSourceEndpoint: "source",
          renderedTargetEndpoint: "target",
          renderedControlPoints: "controls",
          renderedSegmentPoints: "segments",
          controlPoints: "modelControls",
          segmentPoints: "modelSegments",
        } as const;
        cy.edges().forEach((edge) => {
          const instrumentedEdge = edge as unknown as Record<
            keyof typeof getters,
            () => unknown
          >;
          for (const [method, counter] of Object.entries(getters) as [
            keyof typeof getters,
            (typeof getters)[keyof typeof getters],
          ][]) {
            const original = instrumentedEdge[method];
            instrumentedEdge[method] = () => {
              activeCalls[counter]++;
              return original.call(edge);
            };
            restore.push(() => {
              instrumentedEdge[method] = original;
            });
          }
        });
        try {
          readRangeSelectionPreviewReference(cy, box, filter);
          activeCalls = currentCalls;
          readRangeSelectionPreview(cy, box, filter);
        } finally {
          restore.forEach((reset) => reset());
        }
        metrics.push({
          name: `${name}/${filter}`,
          beforeMedianMs: median(before),
          afterMedianMs: median(after),
          beforeMaxMs: Math.max(...before),
          afterMaxMs: Math.max(...after),
          previousCalls,
          currentCalls,
          samePreviewIds: true,
        });
      }
    }
    return {
      nodeCount: 1000,
      edgeCount: 5000,
      viewportEquivalenceVerified: true,
      metrics,
    };
  });
}

Object.assign(globalThis, { runRangeSelectionPreviewBenchmark });

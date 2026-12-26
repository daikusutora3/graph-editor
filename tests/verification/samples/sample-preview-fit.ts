import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createModel } from "../../fixtures/sample-preview-model";
import { verifyRenderedFit } from "../../fixtures/sample-preview-fit";

for (const directed of [false, true]) {
  for (const variant of ["editor", "sample"] as const) {
    for (const bowPx of [-180, -50, -48, -0.5, 0, 0.5, 48, 50, 180]) {
      for (const [targetX, targetY] of [
        [100, 0],
        [0, 100],
        [100, 80],
        [160, 0],
        [20, 0],
        [-20, 0],
        [0, -20],
        [-20, -20],
        [50, 0],
        [0.1, 0],
        [0.5, 0],
        [1, 0],
      ]) {
        const model = createModel(directed, targetX, targetY, bowPx);
        for (const focus of [false, true])
          verifyRenderedFit(model, variant, focus);
      }
    }
    for (const loopDirectionDeg of [-90, 0, 45, 120, 180]) {
      const model = {
        ...createEmptyGraphModel({ directed }),
        nodes: [{ id: "a", order: 0, label: "long label 日本語", x: 0, y: 0 }],
        edges: [
          {
            id: "loop",
            source: "a",
            target: "a",
            routing: {
              loopDirectionDeg,
              loopSweepDeg: 110,
              loopStepSizePx: 40,
            },
          },
        ],
      };
      verifyRenderedFit(model, variant);
      for (const loopStepSizePx of [40, 180]) {
        model.edges[0].routing.loopStepSizePx = loopStepSizePx;
        verifyRenderedFit(model, variant, true, 98, 76);
      }
    }
  }
}
verifyRenderedFit(createModel(true, 50, 0, 180), "editor", true);

for (const variant of ["editor", "sample"] as const)
  for (const focus of [false, true])
    for (const [width, height] of [
      [98, 76],
      [132, 88],
      [160, 150],
      [320, 150],
      [80, 75],
    ])
      for (const bowPx of [0.5, 48, 50, 180])
        for (const targetX of [0.1, 0.5, 160, 10000])
          verifyRenderedFit(
            createModel(true, targetX, 0, bowPx),
            variant,
            focus,
            width,
            height,
          );
const denseModel: GraphModel = {
  ...createEmptyGraphModel({ directed: true }),
  nodes: Array.from({ length: 16 }, (_, index) => ({
    id: `node-${index}`,
    order: index,
    label: `${index}`,
    x: index * 100,
    y: Math.sin(index) * 60,
  })),
  edges: Array.from({ length: 15 }, (_, index) => ({
    id: `edge-${index}`,
    source: `node-${index}`,
    target: `node-${index + 1}`,
    routing: { bowPx: 50, bowT: 0.5 },
  })),
};
for (const variant of ["editor", "sample"] as const)
  for (const focus of [false, true])
    verifyRenderedFit(denseModel, variant, focus, 98, 76);
for (const variant of ["editor", "sample"] as const)
  verifyRenderedFit(createModel(true, 0, 0, 180), variant, true);
verifyRenderedFit(
  {
    ...createEmptyGraphModel(),
    nodes: [{ id: "a", order: 0, label: "long label 日本語", x: 80, y: -120 }],
  },
  "editor",
);

console.log("Sample preview fit verification passed");

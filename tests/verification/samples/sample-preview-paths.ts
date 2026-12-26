import assert from "node:assert/strict";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { defaultEdgeRoutingMeta } from "@/features/graph-editor/core/layout/edge-routing";
import {
  edgeCurveSegments,
  type QuadraticCurveSegment,
} from "@/features/graph-editor/core/layout/edge-route-geometry";
import { clipPreviewEdgeAtTarget } from "@/features/graph-editor/ui/samples/preview-edge-clip";
import {
  createPreparedPreviewEdgePath,
  preparePreviewGeometry,
} from "@/features/graph-editor/ui/samples/preview-geometry";
import {
  createModel,
  verifyCurvePrefix,
  verifyBoundaryEndpoint,
} from "../../fixtures/sample-preview-model";
import { verifyRenderedFit } from "../../fixtures/sample-preview-fit";

verifyClippingFixtures();
verifyPreviewEdgePaths();

assert.equal(
  createPreviewEdgePath({
    directed: true,
    radius: 24,
    scale: 1,
    source: { x: 0, y: 0 },
    target: { x: 100, y: 0 },
  }),
  "M0 0Q38 0 76 0",
  "a straight directed edge ends at its target circle, without an extra gap",
);

for (const targetX of [0.1, 0.5, 1]) {
  const original = createPreviewEdgePath({
    directed: true,
    radius: 24,
    scale: 1,
    source: { x: 0, y: 0 },
    target: { x: targetX, y: 0 },
  })
    .match(/-?\d+(?:\.\d+)?/g)!
    .map(Number);
  for (const scale of [0.2, 0.5, 2, 3]) {
    const scaled = createPreviewEdgePath({
      directed: true,
      radius: 24 * scale,
      scale,
      source: { x: 0, y: 0 },
      target: { x: targetX * scale, y: 0 },
    })
      .match(/-?\d+(?:\.\d+)?/g)!
      .map(Number);
    scaled.forEach((coordinate, index) => {
      assert(
        Math.abs(coordinate - original[index] * scale) < 0.016,
        "clipped arrow endpoints must scale with the rest of the path",
      );
    });
  }
}

function createPreviewEdgePath({
  directed,
  isLoop = false,
  radius,
  routing,
  scale,
  source,
  target,
  targetWidth = radius * 2,
}: {
  directed: boolean;
  isLoop?: boolean;
  radius: number;
  routing?: {
    bowPx: number;
    controlPointDistancesPx?: readonly number[];
    controlPointWeights?: readonly number[];
    loopDirectionDeg: number;
    loopSweepDeg: number;
    loopStepSizePx?: number;
  };
  scale: number;
  source: { x: number; y: number };
  target: { x: number; y: number };
  targetWidth?: number;
}) {
  const model = createEmptyGraphModel();
  model.settings.directed = directed;
  model.nodes = [
    { id: "a", label: "a", order: 0, ...source },
    ...(isLoop ? [] : [{ id: "b", label: "b", order: 1, ...target }]),
  ];
  model.edges = [{ id: "edge", source: "a", target: isLoop ? "a" : "b" }];
  const route = {
    ...defaultEdgeRoutingMeta,
    ...routing,
    controlPointDistancesPx: (
      routing?.controlPointDistancesPx ?? [routing?.bowPx ?? 0]
    ).map((value) => value * scale),
    controlPointWeights: [...(routing?.controlPointWeights ?? [0.5])],
  };
  const prepared = preparePreviewGeometry(
    model,
    new Map([["edge", route]]),
    false,
  );
  return createPreparedPreviewEdgePath(prepared.edgeById.get("edge")!, {
    directed,
    radius,
    scale,
    targetWidth,
    editorLike: false,
    toPoint: (x, y) => ({ x, y }),
  });
}

function verifyPreviewEdgePaths() {
  const loopPath = createPreviewEdgePath({
    directed: true,
    isLoop: true,
    radius: 8,
    routing: { bowPx: 0, loopDirectionDeg: -45, loopSweepDeg: 70 },
    scale: 1,
    source: { x: 20, y: 20 },
    target: { x: 20, y: 20 },
  });

  const loopCoordinates = loopPath.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (
    !loopPath.includes("C") ||
    loopCoordinates[2] >= 20 ||
    loopCoordinates[3] >= 20 ||
    loopCoordinates[4] >= 20 ||
    loopCoordinates[5] >= 20
  ) {
    throw new Error(
      "preview self-loop edges should match Cytoscape's loop direction",
    );
  }

  const parallelPath = createPreviewEdgePath({
    directed: false,
    radius: 8,
    routing: { bowPx: 36, loopDirectionDeg: -45, loopSweepDeg: 70 },
    scale: 0.5,
    source: { x: 0, y: 0 },
    target: { x: 100, y: 0 },
  });

  if (!parallelPath.includes("Q")) {
    throw new Error("preview bowed edges should render as quadratic paths");
  }
  const largerLoop = createPreviewEdgePath({
    directed: true,
    isLoop: true,
    radius: 8,
    routing: {
      bowPx: 0,
      loopDirectionDeg: -45,
      loopSweepDeg: 70,
      loopStepSizePx: 80,
    },
    scale: 1,
    source: { x: 20, y: 20 },
    target: { x: 20, y: 20 },
  });
  const largerCoordinates = largerLoop.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  if (
    Math.abs(
      Math.hypot(largerCoordinates[2]! - 20, largerCoordinates[3]! - 20) -
        2 * Math.hypot(loopCoordinates[2]! - 20, loopCoordinates[3]! - 20),
    ) > 0.03
  ) {
    throw new Error(
      "preview loop controls should grow with the transient loop size",
    );
  }
  const fittedLoop = createPreviewEdgePath({
    directed: false,
    isLoop: true,
    radius: 3,
    routing: {
      bowPx: 0,
      loopDirectionDeg: 0,
      loopSweepDeg: 70,
      loopStepSizePx: 180,
    },
    scale: 0.1,
    source: { x: 50, y: 40 },
    target: { x: 50, y: 40 },
  });
  const fittedCoordinates = fittedLoop.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  if (
    Math.hypot(fittedCoordinates[2]! - 50, fittedCoordinates[3]! - 40) > 25.21
  ) {
    throw new Error(
      "enlarged preview loops should fit within their scaled control bounds",
    );
  }
}

function verifyClippingFixtures() {
  for (const [x, y, width, height, distances, weights] of [
    [160, 0, 48, 48, [60], [0.5]],
    [160, 0, 48, 48, [60], [0.05]],
    [160, 0, 48, 48, [-60], [0.95]],
    [160, 0, 240, 48, [60], [0.5]],
    [20, 0, 48, 48, [180], [0.5]],
    [0.1, 0, 48, 48, [180], [0.5]],
    [20, 0, 48, 48, [0], [0.5]],
    [20, 0, 48, 48, [1], [0.5]],
    [160, 0, 48, 52.8, [60], [0.5]],
    [0, 160, 240, 48, [60], [0.5]],
    [160, 0, 48, 48, [120, -200, 180], [0.2, 0.5, 0.8]],
    [160, 0, 380, 48, [120, -200, 180], [0.2, 0.5, 0.8]],
    [160, 0, 380, 48, [180, 0, 0], [0.2, 0.5, 0.8]],
    [160, 0, 380, 48, [200, 0, -200, 0, 0], [0.1, 0.3, 0.5, 0.7, 0.9]],
  ] as const) {
    const source = { x: 0, y: 0 };
    const target = { x, y, width, height };
    const original = edgeCurveSegments(source, target, {
      controlPointDistancesPx: distances,
      controlPointWeights: weights,
    });
    const frozen = original.map((segment) =>
      Object.freeze({
        start: Object.freeze({ ...segment.start }),
        control: Object.freeze({ ...segment.control }),
        end: Object.freeze({ ...segment.end }),
      }),
    );
    const clipped = clipPreviewEdgeAtTarget(Object.freeze(frozen), {
      centre: target,
      width,
      height,
    });
    verifyCurvePrefix(clipped, original);
    verifyBoundaryEndpoint(clipped.at(-1)!.end, original, target, 1e-5);
    const path = createPreviewEdgePath({
      directed: true,
      radius: height / 2,
      targetWidth: width,
      scale: 1,
      source,
      target,
      routing: {
        bowPx: distances[0],
        controlPointDistancesPx: distances,
        controlPointWeights: weights,
        loopDirectionDeg: -45,
        loopSweepDeg: 70,
      },
    });
    verifyCurvePrefix(readQuadraticPath(path), original);
    if (x === 20 && distances[0] <= 1)
      assert.equal(
        clipped,
        frozen,
        "fully covered edges retain their original curve",
      );
    if (width === 380 && distances.at(-2) === 0)
      assert(
        clipped.length < original.length,
        "target-covered final segments are removed after the last visible entry",
      );
  }
  const longPillModel = createModel(true, 160, 0, 60);
  longPillModel.nodes[1].label = "long label 日本語";
  for (const variant of ["editor", "sample"] as const)
    for (const focus of [false, true])
      verifyRenderedFit(longPillModel, variant, focus);
}

function readQuadraticPath(path: string): QuadraticCurveSegment[] {
  const tokens = path.match(/[MQ]|-?\d+(?:\.\d+)?/g)!;
  assert.equal(tokens[0], "M");
  let start = { x: Number(tokens[1]), y: Number(tokens[2]) };
  const segments: QuadraticCurveSegment[] = [];
  for (let index = 3; index < tokens.length; index += 5) {
    assert.equal(tokens[index], "Q");
    const control = {
      x: Number(tokens[index + 1]),
      y: Number(tokens[index + 2]),
    };
    const end = { x: Number(tokens[index + 3]), y: Number(tokens[index + 4]) };
    segments.push({ start, control, end });
    start = end;
  }
  return segments;
}

console.log("Sample preview paths verification passed");

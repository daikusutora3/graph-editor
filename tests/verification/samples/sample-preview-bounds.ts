import assert from "node:assert/strict";
import samplePreviewSvg from "@/tests/fixtures/sample-preview-svg.json";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { computeEdgeRouting } from "@/features/graph-editor/core/layout/edge-routing";
import { sampleEdgeCurve } from "@/features/graph-editor/core/layout/edge-route-geometry";
import { SampleGraphPreview } from "@/features/graph-editor/ui/samples/SampleGraphPreview";
import { previewCurveBounds } from "@/features/graph-editor/ui/samples/preview-curve-bounds";
import {
  preparePreviewGeometry,
  type PreviewGeometryWork,
} from "@/features/graph-editor/ui/samples/preview-geometry";
import { samplePreviewSvgCases } from "@/tests/fixtures/sample-preview-svg-cases";
import { createModel, near } from "../../fixtures/sample-preview-model";

verifyPreparedGeometry();

const quadratic = previewCurveBounds([
  { x: 0, y: 0 },
  { x: -100, y: 180 },
  { x: 100, y: 0 },
]);
near(quadratic.minX, -100 / 3);
near(quadratic.maxX, 100);
near(quadratic.minY, 0);
near(quadratic.maxY, 90);

const cubic = previewCurveBounds([
  { x: 0, y: 0 },
  { x: 100, y: 180 },
  { x: -100, y: -180 },
  { x: 0, y: 0 },
]);
near(cubic.minX, -100 / (2 * Math.sqrt(3)));
near(cubic.maxX, 100 / (2 * Math.sqrt(3)));
near(cubic.minY, -180 / (2 * Math.sqrt(3)));
near(cubic.maxY, 180 / (2 * Math.sqrt(3)));

const degenerateCubic = previewCurveBounds([
  { x: 0, y: 0 },
  { x: 20, y: 40 },
  { x: 40, y: 40 },
  { x: 60, y: 0 },
]);
near(degenerateCubic.minX, 0);
near(degenerateCubic.maxX, 60);
near(degenerateCubic.maxY, 30);
assert.deepEqual(
  previewCurveBounds([
    { x: 2, y: -3 },
    { x: 2, y: -3 },
    { x: 2, y: -3 },
  ]),
  { minX: 2, maxX: 2, minY: -3, maxY: -3 },
);

const bowedModel = createModel();
const bounds = preparePreviewGeometry(
  bowedModel,
  computeEdgeRouting(bowedModel, { mode: "simple" }),
  true,
).modelBounds;
near(bounds.minX, -24);
near(bounds.width, 148);
near(bounds.minY, -24);
near(bounds.height, 114);

const multiRoutes = computeEdgeRouting(bowedModel, { mode: "simple" });
const multiCurve = {
  controlPointDistancesPx: [120, -200, 180],
  controlPointWeights: [0.2, 0.5, 0.8],
};
multiRoutes.set("edge", { ...multiRoutes.get("edge")!, ...multiCurve });
const multiBounds = preparePreviewGeometry(
  bowedModel,
  multiRoutes,
  true,
).modelBounds;
for (const point of sampleEdgeCurve(
  bowedModel.nodes[0],
  bowedModel.nodes[1],
  multiCurve,
  200,
)) {
  assert(
    point.x >= multiBounds.minX - 1e-8 &&
      point.x <= multiBounds.minX + multiBounds.width + 1e-8,
  );
  assert(
    point.y >= multiBounds.minY - 1e-8 &&
      point.y <= multiBounds.minY + multiBounds.height + 1e-8,
  );
}
assert(
  multiBounds.minY < -24 && multiBounds.minY + multiBounds.height > 24,
  "chained quadratic bounds include bends on both sides of the chord",
);

assert.deepEqual(
  preparePreviewGeometry(createEmptyGraphModel(), new Map(), true).modelBounds,
  {
    minX: -1,
    minY: -1,
    width: 2,
    height: 2,
  },
);

console.log("Sample preview bounds verification passed");

function verifyPreparedGeometry() {
  const cases = samplePreviewSvgCases();
  for (const { name, ...props } of cases) {
    const golden = (samplePreviewSvg as Record<string, string>)[name];
    if (!golden) continue;

    const actual = renderToStaticMarkup(
      createElement(SampleGraphPreview, props),
    ).replace(/[-+]?\d+\.\d+(?:e[-+]?\d+)?/gi, (number) =>
      String(Number(Number(number).toFixed(6))),
    );
    assert.equal(actual, golden, `${name}: complete representative SVG`);
  }

  const { model } = cases.find(({ name }) => name === "chunked-editor")!;
  const work: PreviewGeometryWork = {
    nodeIndexBuilds: 0,
    nodeWidthReads: 0,
    edgeSegmentBuilds: 0,
    targetClips: 0,
    loopBuilds: 0,
  };
  const geometry = preparePreviewGeometry(
    model,
    computeEdgeRouting(model, { mode: "simple" }),
    true,
    1,
    work,
  );
  assert.deepEqual(
    work,
    {
      nodeIndexBuilds: 1,
      nodeWidthReads: 260,
      edgeSegmentBuilds: 259,
      targetClips: 259,
      loopBuilds: 0,
    },
    "one shared index, width and curve/clip preparation per directed editor preview",
  );
  assert.equal(geometry.nodeById.get("n259"), model.nodes[259]);
  assert.equal(geometry.edgeById.size, 259);
  assert(
    geometry.edgeById.get("e0")!.clippedSegments,
    "arrow bounds and SVG share the prepared target clip",
  );
  const markup = renderToStaticMarkup(
    createElement(SampleGraphPreview, { model, variant: "editor" }),
  );
  assert.equal(
    [...markup.matchAll(/<rect\b/g)].length,
    260,
    "all node chunks are rendered",
  );
  assert.equal(
    [...markup.matchAll(/<path\b[^>]*stroke=/g)].length,
    259,
    "all edge chunks are rendered",
  );

  const mixed = cases.find(
    ({ name }) => name === "true-editor-false-true-98",
  )!.model;
  const mixedWork: PreviewGeometryWork = {
    nodeIndexBuilds: 0,
    nodeWidthReads: 0,
    edgeSegmentBuilds: 0,
    targetClips: 0,
    loopBuilds: 0,
  };
  const mixedGeometry = preparePreviewGeometry(
    mixed,
    computeEdgeRouting(mixed, { mode: "simple" }),
    true,
    1,
    mixedWork,
  );
  assert.deepEqual(mixedWork, {
    nodeIndexBuilds: 1,
    nodeWidthReads: 3,
    edgeSegmentBuilds: 3,
    targetClips: 3,
    loopBuilds: 1,
  });
  assert(
    !mixedGeometry.edgeById.has("missing"),
    "dangling endpoints are omitted consistently",
  );
  const gallery = preparePreviewGeometry(
    mixed,
    computeEdgeRouting(mixed, { mode: "simple" }),
    false,
  );
  assert(
    !gallery.edgeById.get("straight")!.clippedSegments,
    "fixed screen-size gallery targets are clipped after fitting",
  );
  console.log(
    JSON.stringify({
      previewNodes: model.nodes.length,
      previewEdges: model.edges.length,
      work,
    }),
  );
}

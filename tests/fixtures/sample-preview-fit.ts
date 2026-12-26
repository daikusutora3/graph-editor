import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { computeEdgeRouting } from "@/features/graph-editor/core/layout/edge-routing";
import {
  edgeCurveSegments,
  type QuadraticCurveSegment,
} from "@/features/graph-editor/core/layout/edge-route-geometry";
import { SampleGraphPreview } from "@/features/graph-editor/ui/samples/SampleGraphPreview";
import {
  near,
  verifyCurvePrefix,
  verifyBoundaryEndpoint,
} from "./sample-preview-model";

export function verifyRenderedFit(
  model: GraphModel,
  variant: "sample" | "editor",
  focus = false,
  width = 160,
  height = 150,
) {
  const markup = renderToStaticMarkup(
    createElement(SampleGraphPreview, {
      model,
      width,
      height,
      variant,
      focus,
    }),
  );
  const paths = [
    ...markup.matchAll(/<path\b[^>]*d="([^"]+)"[^>]*stroke="[^"]+"[^>]*>/g),
  ];
  const nodes = [...markup.matchAll(/<(?:rect|circle)\b[^>]+/g)].map(
    ([shape], index) => {
      const read = (attribute: string) =>
        Number(shape.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
      const centre = shape.startsWith("<rect")
        ? {
            x: read("x") + read("width") / 2,
            y: read("y") + read("height") / 2,
            width: read("width"),
            height: read("height"),
          }
        : {
            x: read("cx"),
            y: read("cy"),
            width: read("r") * 2,
            height: read("r") * 2,
          };
      return [model.nodes[index].id, centre] as const;
    },
  );
  const nodeCentres = new Map(nodes);
  const visibleEdges = model.edges.filter((edge) => {
    const source = model.nodes.find((node) => node.id === edge.source)!;
    const target = model.nodes.find((node) => node.id === edge.target)!;
    return (
      edge.source === edge.target ||
      source.x !== target.x ||
      source.y !== target.y
    );
  });
  const routes = computeEdgeRouting(model, { mode: "simple" });
  if (model.settings.directed)
    assert.match(markup, /<marker\b[^>]*refX="5\.25"/);
  assert.equal(
    paths.length,
    visibleEdges.length,
    "every visible edge is included, without an arrow for coincident distinct vertices",
  );
  for (const [edgeIndex, [pathTag, path]] of paths.entries()) {
    assert.equal(
      pathTag.includes("marker-end="),
      model.settings.directed,
      "only directed edges have an arrow marker",
    );
    const tokens = path.match(/[MQCL]|-?\d+(?:\.\d+)?/g)!;
    const edgeStroke = Number(pathTag.match(/\bstroke-width="([^"]+)"/)![1]);
    let start = { x: 0, y: 0 };
    let finalControl = start;
    let firstControl: { x: number; y: number } | null = null;
    const quadratics: QuadraticCurveSegment[] = [];
    for (let index = 0; index < tokens.length;) {
      const command = tokens[index++];
      if (command === "M") {
        start = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
        continue;
      }
      const count = command === "C" ? 3 : command === "Q" ? 2 : 1;
      const points = [start];
      for (let control = 0; control < count; control++) {
        points.push({ x: Number(tokens[index++]), y: Number(tokens[index++]) });
      }
      firstControl ??= points[1];
      finalControl = points.at(-2)!;
      if (count === 2)
        quadratics.push({ start, control: points[1], end: points[2] });
      for (let sample = 0; sample <= 200; sample++) {
        const t = sample / 200;
        const weights =
          count === 3
            ? [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3]
            : count === 2
              ? [(1 - t) ** 2, 2 * (1 - t) * t, t ** 2]
              : [1 - t, t];
        const x = points.reduce(
          (sum, point, pointIndex) => sum + point.x * weights[pointIndex],
          0,
        );
        const y = points.reduce(
          (sum, point, pointIndex) => sum + point.y * weights[pointIndex],
          0,
        );
        assert(
          x - edgeStroke / 2 >= 1 &&
            x + edgeStroke / 2 <= width - 1 &&
            y - edgeStroke / 2 >= 1 &&
            y + edgeStroke / 2 <= height - 1,
          `${variant} painted curve leaves ${width}x${height} preview at ${x},${y}: ${path}`,
        );
      }
      start = points.at(-1)!;
    }
    if (model.settings.directed) {
      const marker = markup.match(/<marker\b[^>]*>/)![0];
      assert.match(marker, /markerUnits="strokeWidth"/);
      assert.match(marker, /orient="auto"/);
      const readMarker = (attribute: string) =>
        Number(marker.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
      const arrowScale = variant === "editor" ? model.settings.arrowScale : 1;
      near(readMarker("markerWidth"), 5.25 * arrowScale);
      near(readMarker("markerHeight"), 4.5 * arrowScale);
      const triangle = markup
        .match(/<marker\b[^>]*><path\b[^>]*d="([^"]+)"/)![1]
        .match(/-?\d+(?:\.\d+)?/g)!
        .map(Number);
      const viewBox = marker
        .match(/\bviewBox="([^"]+)"/)![1]
        .split(" ")
        .map(Number);
      const markerScale = Math.min(
        readMarker("markerWidth") / viewBox[2],
        readMarker("markerHeight") / viewBox[3],
      );
      const angle = Math.atan2(
        start.y - finalControl.y,
        start.x - finalControl.x,
      );
      for (let index = 0; index < triangle.length; index += 2) {
        const localX =
          (triangle[index] - readMarker("refX")) * markerScale * edgeStroke;
        const localY =
          (triangle[index + 1] - readMarker("refY")) * markerScale * edgeStroke;
        const x = start.x + localX * Math.cos(angle) - localY * Math.sin(angle);
        const y = start.y + localX * Math.sin(angle) + localY * Math.cos(angle);
        assert(
          x >= 1 && x <= width - 1 && y >= 1 && y <= height - 1,
          `${variant} marker vertex leaves ${width}x${height} preview at ${x},${y}: ${path}`,
        );
      }
    }
    const edge = visibleEdges[edgeIndex];
    const source = nodeCentres.get(edge.source)!;
    const target = nodeCentres.get(edge.target)!;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy);
    if (length > 0) {
      const progress =
        ((start.x - source.x) * dx + (start.y - source.y) * dy) /
        (length * length);
      const roundingTolerance = 0.025 / length;
      assert(
        progress >= (model.settings.directed ? 0 : 1) - roundingTolerance &&
          progress <= 1 + roundingTolerance,
        `${variant} edge endpoint must remain toward its target: ${path}`,
      );
      assert(
        (start.x - finalControl.x) * dx + (start.y - finalControl.y) * dy >=
          -0.025 * length,
        `${variant} arrow tangent must point along the source-to-target chord: ${path}`,
      );
      if (edge.routing?.bowPx && firstControl) {
        const bend =
          dx * (firstControl.y - source.y) - dy * (firstControl.x - source.x);
        assert(
          Math.sign(bend) === Math.sign(edge.routing.bowPx) ||
            Math.abs(bend) < 0.025 * length,
          `${variant} shortening must retain the curve's bend side: ${path}`,
        );
      }
      const sourceModel = model.nodes.find((node) => node.id === edge.source)!;
      const targetModel = model.nodes.find((node) => node.id === edge.target)!;
      const scale =
        length /
        Math.hypot(
          targetModel.x - sourceModel.x,
          targetModel.y - sourceModel.y,
        );
      const route = routes.get(edge.id)!;
      const original = edgeCurveSegments(source, target, {
        controlPointDistancesPx: route.controlPointDistancesPx.map(
          (distance) => distance * scale,
        ),
        controlPointWeights: route.controlPointWeights,
      });
      verifyCurvePrefix(quadratics, original);
      if (model.settings.directed)
        verifyBoundaryEndpoint(quadratics.at(-1)!.end, original, target);
    }
  }
  for (const [rect] of markup.matchAll(/<rect\b[^>]+/g)) {
    const read = (attribute: string) =>
      Number(rect.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
    const x = read("x"),
      y = read("y");
    const stroke = read("stroke-width") / 2;
    near(read("rx"), Math.min(read("width"), read("height")) / 2);
    near(read("ry"), read("rx"));
    assert(
      x - stroke >= 1 &&
        x + read("width") + stroke <= width - 1 &&
        y - stroke >= 1 &&
        y + read("height") + stroke <= height - 1,
      `editor painted pill leaves ${width}x${height} preview: ${rect}`,
    );
  }
  for (const [circle] of markup.matchAll(/<circle\b[^>]+/g)) {
    const read = (attribute: string) =>
      Number(circle.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
    const x = read("cx"),
      y = read("cy"),
      radius = read("r") + read("stroke-width") / 2;
    const dense = model.nodes.length >= 12 || model.edges.length >= 30;
    const veryDense = model.nodes.length >= 16 || model.edges.length >= 40;
    near(
      read("r"),
      (veryDense ? 2.2 : dense ? 2.8 : Math.min(width, height) / 28) *
        (focus ? 1.1 : 1),
    );
    assert(
      x - radius >= 1 &&
        x + radius <= width - 1 &&
        y - radius >= 1 &&
        y + radius <= height - 1,
      `sample painted node leaves ${width}x${height} preview: ${circle}`,
    );
  }
}

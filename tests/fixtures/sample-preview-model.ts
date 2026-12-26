import assert from "node:assert/strict";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import type {
  EdgeCurvePoint,
  QuadraticCurveSegment,
} from "@/features/graph-editor/core/layout/edge-route-geometry";

export function createModel(
  directed = false,
  targetX = 100,
  targetY = 0,
  bowPx = 180,
): GraphModel {
  return {
    ...createEmptyGraphModel({ directed }),
    nodes: [
      { id: "a", order: 0, label: "A", x: 0, y: 0 },
      { id: "b", order: 1, label: "B", x: targetX, y: targetY },
    ],
    edges: [
      { id: "edge", source: "a", target: "b", routing: { bowPx, bowT: 0.5 } },
    ],
  };
}

export function near(actual: number, expected: number) {
  assert(
    Math.abs(actual - expected) < 1e-8,
    `expected ${expected}, got ${actual}`,
  );
}

export function verifyCurvePrefix(
  actual: readonly QuadraticCurveSegment[],
  original: readonly QuadraticCurveSegment[],
) {
  assert(actual.length > 0 && actual.length <= original.length);
  for (const [index, segment] of actual.entries()) {
    const expected = original[index];
    const cx = expected.control.x - expected.start.x;
    const cy = expected.control.y - expected.start.y;
    const denominator = cx * cx + cy * cy;
    const cut =
      denominator === 0
        ? 1
        : Math.max(
            0,
            Math.min(
              1,
              ((segment.control.x - expected.start.x) * cx +
                (segment.control.y - expected.start.y) * cy) /
                denominator,
            ),
          );
    if (index < actual.length - 1) assert(Math.abs(cut - 1) < 0.001);
    for (let sample = 0; sample <= 100; sample++) {
      const parameter = sample / 100;
      const point = quadraticPolynomial(segment, parameter);
      const expectedPoint = quadraticPolynomial(expected, parameter * cut);
      assert(
        Math.hypot(point.x - expectedPoint.x, point.y - expectedPoint.y) <
          0.025,
        "the clipped SVG must follow an exact prefix of the original curve",
      );
    }
  }
}

export function verifyBoundaryEndpoint(
  endpoint: EdgeCurvePoint,
  original: readonly QuadraticCurveSegment[],
  target: EdgeCurvePoint & { width: number; height: number },
  tolerance = 0.025,
) {
  const radius = Math.min(target.width, target.height) / 2;
  const distance = (point: EdgeCurvePoint) =>
    Math.hypot(
      Math.max(0, Math.abs(point.x - target.x) - target.width / 2 + radius),
      Math.max(0, Math.abs(point.y - target.y) - target.height / 2 + radius),
    ) - radius;
  const outside = original.some((segment) =>
    Array.from({ length: 201 }, (_, index) =>
      distance(quadraticPolynomial(segment, index / 200)),
    ).some((value) => value > 1e-8),
  );
  assert(
    outside
      ? Math.abs(distance(endpoint)) < tolerance
      : Math.hypot(endpoint.x - target.x, endpoint.y - target.y) < tolerance,
    `visible directed edges must reach the target pill boundary; covered edges stay beneath it: ${JSON.stringify({ endpoint, target, outside, distance: distance(endpoint), original })}`,
  );
}

function quadraticPolynomial(
  segment: QuadraticCurveSegment,
  parameter: number,
) {
  const inverse = 1 - parameter;
  return {
    x:
      inverse * inverse * segment.start.x +
      2 * inverse * parameter * segment.control.x +
      parameter * parameter * segment.end.x,
    y:
      inverse * inverse * segment.start.y +
      2 * inverse * parameter * segment.control.y +
      parameter * parameter * segment.end.y,
  };
}

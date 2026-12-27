import { MAX_BOW_PX } from "../graph/edge-routing-overrides";
import type { EdgeRoutingOverride, GraphNode } from "../graph/model";
import { nodeGeometryWidth, nodeGeometryHeight } from "../graph/node-size";

export type EdgeCurveGeometry = {
  controlPointDistancesPx: readonly number[];
  controlPointWeights: readonly number[];
};

export type EdgeCurvePoint = {
  x: number;
  y: number;
};

export type QuadraticCurveSegment = {
  start: EdgeCurvePoint;
  control: EdgeCurvePoint;
  end: EdgeCurvePoint;
};

const MIN_BOW_WEIGHT = 0.05;
const MAX_BOW_WEIGHT = 0.95;

export type EdgeChord = ReturnType<typeof edgeChord>;

export function edgeChord(start: EdgeCurvePoint, end: EdgeCurvePoint) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // At coincident endpoints the direction stays zero without dividing by zero.
  return { start, dx, dy, length: Math.hypot(dx, dy) || 1 };
}

export function quadraticControlThroughPoint(
  { start, dx, dy, length }: EdgeChord,
  point: EdgeCurvePoint,
): EdgeCurvePoint {
  const px = point.x - start.x;
  const py = point.y - start.y;
  const along = (px * dx + py * dy) / length;
  const perpendicular = (px * -dy + py * dx) / length;
  const weight = clampWeight(along / length);
  const u =
    Math.abs(1 - 2 * weight) < 1e-6
      ? 0.5
      : (-weight + Math.sqrt(weight - weight * weight)) / (1 - 2 * weight);
  const distance = perpendicular / (2 * u * (1 - u));

  return {
    x: start.x + (dx / length) * weight * length + (-dy / length) * distance,
    y: start.y + (dy / length) * weight * length + (dx / length) * distance,
  };
}

export function curveFromControlPoint(
  { start, dx, dy, length }: EdgeChord,
  control: EdgeCurvePoint,
  { limitBow = true }: { limitBow?: boolean } = {},
): EdgeCurveGeometry {
  const cx = control.x - start.x;
  const cy = control.y - start.y;
  const distance = (cx * -dy + cy * dx) / length;

  return singleBowCurve(
    limitBow ? clampBow(distance) : distance,
    clampWeight((cx * dx + cy * dy) / (length * length)),
  );
}

export function curveThroughChordOffset(
  chord: EdgeChord,
  weight: number,
  offsetPx: number,
): EdgeCurveGeometry {
  const { start, dx, dy, length } = chord;
  const point = {
    x: start.x + dx * weight + (-dy / length) * offsetPx,
    y: start.y + dy * weight + (dx / length) * offsetPx,
  };

  return curveFromControlPoint(
    chord,
    quadraticControlThroughPoint(chord, point),
  );
}

export function clampBow(bowPx: number) {
  return Math.max(-MAX_BOW_PX, Math.min(MAX_BOW_PX, bowPx));
}

function clampWeight(weight: number) {
  return Math.max(MIN_BOW_WEIGHT, Math.min(MAX_BOW_WEIGHT, weight));
}

export function singleBowCurve(bowPx: number, weight = 0.5): EdgeCurveGeometry {
  return {
    controlPointDistancesPx: [bowPx],
    controlPointWeights: [weight],
  };
}

export function reverseEdgeCurve(curve: EdgeCurveGeometry): EdgeCurveGeometry {
  return {
    controlPointDistancesPx: [...curve.controlPointDistancesPx]
      .reverse()
      .map((distance) => -distance),
    controlPointWeights: [...curve.controlPointWeights]
      .reverse()
      .map((weight) => 1 - weight),
  };
}

export function offsetEdgeCurve(
  curve: EdgeCurveGeometry,
  offsetPx: number,
): EdgeCurveGeometry {
  if (offsetPx === 0) {
    return curve;
  }

  return {
    ...curve,
    controlPointDistancesPx: curve.controlPointDistancesPx.map(
      (distance) => distance + offsetPx,
    ),
  };
}

export function edgeCurveSegments(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
): QuadraticCurveSegment[] {
  const controls = edgeCurveControlPoints(source, target, curve);

  if (controls.length === 0) {
    return [];
  }

  return controls.map((control, index) => ({
    start:
      index === 0 ? source : midpoint(controls[index - 1] ?? source, control),
    control,
    end:
      index === controls.length - 1
        ? target
        : midpoint(control, controls[index + 1] ?? target),
  }));
}

function edgeCurveControlPoints(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy);
  const normalX = length === 0 ? 0 : -dy / length;
  const normalY = length === 0 ? 0 : dx / length;
  const count = Math.min(
    curve.controlPointDistancesPx.length,
    curve.controlPointWeights.length,
  );

  return Array.from({ length: count }, (_, index) => {
    const weight = curve.controlPointWeights[index] ?? 0.5;
    const distance = curve.controlPointDistancesPx[index] ?? 0;

    return {
      x: source.x + dx * weight + normalX * distance,
      y: source.y + dy * weight + normalY * distance,
    };
  });
}

export function sampleEdgeCurve(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
  samplesPerSegment = 12,
) {
  const segments = edgeCurveSegments(source, target, curve);

  if (segments.length === 0) {
    return [source, target];
  }

  const steps = Math.max(2, samplesPerSegment);
  return segments.flatMap((segment, index) => {
    // Adjacent segments share their endpoint.
    const first = index === 0 ? 0 : 1;
    return Array.from({ length: steps + 1 - first }, (_, i) =>
      quadraticPoint(segment, (i + first) / steps),
    );
  });
}

function sampledLength(
  samples: readonly EdgeCurvePoint[],
  cumulative?: number[],
) {
  let totalLength = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1]!;
    const current = samples[index]!;
    totalLength += Math.hypot(current.x - previous.x, current.y - previous.y);
    cumulative?.push(totalLength);
  }
  return totalLength;
}

export function edgeCurveMidpoint(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
) {
  const samples = sampleEdgeCurve(source, target, curve, 16);
  const lengths: number[] = [];
  const targetLength = sampledLength(samples, lengths) / 2;
  const segmentIndex = lengths.findIndex((length) => length >= targetLength);

  if (segmentIndex < 0) {
    return midpoint(source, target);
  }

  const previousLength =
    segmentIndex === 0 ? 0 : (lengths[segmentIndex - 1] ?? 0);
  const segmentLength =
    (lengths[segmentIndex] ?? previousLength) - previousLength;
  const ratio =
    segmentLength === 0 ? 0 : (targetLength - previousLength) / segmentLength;
  const start = samples[segmentIndex] ?? source;
  const end = samples[segmentIndex + 1] ?? target;

  return {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
  };
}

export function edgeCurveSvgPath(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
) {
  const segments = edgeCurveSegments(source, target, curve);

  if (segments.length === 0) {
    return `M${round(source.x)} ${round(source.y)}L${round(target.x)} ${round(target.y)}`;
  }

  return [
    `M${round(segments[0]?.start.x ?? source.x)} ${round(
      segments[0]?.start.y ?? source.y,
    )}`,
    ...segments.map(
      (segment) =>
        `Q${round(segment.control.x)} ${round(segment.control.y)} ${round(
          segment.end.x,
        )} ${round(segment.end.y)}`,
    ),
  ].join("");
}

export function createCurveNodeDistance(
  source: GraphNode,
  target: GraphNode,
  curve: EdgeCurveGeometry,
) {
  const pieces: {
    start: EdgeCurvePoint;
    end: EdgeCurvePoint;
    error: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }[] = [];
  let scale = 1;
  const visit = (segment: QuadraticCurveSegment, depth: number) => {
    const { start, control, end } = segment;
    const error = pointSegmentDistance(control, start, end) / 2;
    if (error <= 0.25 || depth >= 16) {
      pieces.push({
        start,
        end,
        error,
        minX: Math.min(start.x, end.x),
        maxX: Math.max(start.x, end.x),
        minY: Math.min(start.y, end.y),
        maxY: Math.max(start.y, end.y),
      });
      scale = Math.max(
        scale,
        Math.abs(start.x),
        Math.abs(start.y),
        Math.abs(end.x),
        Math.abs(end.y),
        error,
      );
      return;
    }
    const a = { x: (start.x + control.x) / 2, y: (start.y + control.y) / 2 };
    const b = { x: (end.x + control.x) / 2, y: (end.y + control.y) / 2 };
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    visit({ start, control: a, end: mid }, depth + 1);
    visit({ start: mid, control: b, end }, depth + 1);
  };
  for (const segment of edgeCurveSegments(source, target, curve))
    visit(segment, 0);
  // Collision callers only need min(distance, clearance). Omitting the cap
  // still returns the full distance for geometry queries.
  const measure = (node: GraphNode, cap = Infinity) => {
    const span = Math.max(
      0,
      (nodeGeometryWidth(node) - nodeGeometryHeight(node)) / 2,
    );
    const left = { x: node.x - span, y: node.y };
    const right = { x: node.x + span, y: node.y };
    // As in the Rust kernel, allow for both subdivision and rounding error
    // before ruling out a piece by its bounding box.
    const guard = Math.max(
      1e-9,
      Number.EPSILON *
        64 *
        Math.max(scale, Math.abs(left.x), Math.abs(right.x), Math.abs(node.y)),
    );
    let minimum = cap;
    for (const piece of pieces) {
      const reach = minimum + piece.error + guard;
      if (
        piece.maxY < node.y - reach ||
        piece.minY > node.y + reach ||
        piece.maxX < left.x - reach ||
        piece.minX > right.x + reach
      )
        continue;
      minimum = Math.min(
        minimum,
        segmentDistance(piece.start, piece.end, left, right) - piece.error,
      );
    }
    return minimum;
  };
  if (source.x !== target.x || source.y !== target.y) return measure;
  return reuseCoincidentDistance(measure, source, target);
}

// Before layout many edges and obstacles may share one point. For that point
// the distance depends only on the horizontal span and the requested cap.
function reuseCoincidentDistance(
  measure: (node: GraphNode, cap: number) => number,
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
) {
  const { x, y } = source;
  let lastSpan = NaN,
    lastCap = NaN,
    distance = NaN;
  return (node: GraphNode, cap = Infinity) => {
    if (
      node.x !== x ||
      node.y !== y ||
      source.x !== x ||
      source.y !== y ||
      target.x !== x ||
      target.y !== y
    )
      return measure(node, cap);
    const span = nodeGeometryWidth(node) - nodeGeometryHeight(node);
    if (span !== lastSpan || !Object.is(cap, lastCap)) {
      distance = measure(node, cap);
      lastSpan = span;
      lastCap = cap;
    }
    return distance;
  };
}

function pointSegmentDistance(
  p: EdgeCurvePoint,
  a: EdgeCurvePoint,
  b: EdgeCurvePoint,
) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function segmentDistance(
  a: EdgeCurvePoint,
  b: EdgeCurvePoint,
  c: EdgeCurvePoint,
  d: EdgeCurvePoint,
) {
  if (a.y !== b.y) {
    const t = (c.y - a.y) / (b.y - a.y);
    const x = a.x + t * (b.x - a.x);
    if (t >= 0 && t <= 1 && x >= c.x && x <= d.x) return 0;
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    c.x === d.x ? Infinity : pointSegmentDistance(d, a, b),
  );
}

export function approximateCurveLength(
  source: EdgeCurvePoint,
  target: EdgeCurvePoint,
  curve: EdgeCurveGeometry,
) {
  return sampledLength(sampleEdgeCurve(source, target, curve));
}

export function quadraticPoint(
  segment: QuadraticCurveSegment,
  t: number,
): EdgeCurvePoint {
  const inverse = 1 - t;

  return {
    x:
      inverse * inverse * segment.start.x +
      2 * inverse * t * segment.control.x +
      t * t * segment.end.x,
    y:
      inverse * inverse * segment.start.y +
      2 * inverse * t * segment.control.y +
      t * t * segment.end.y,
  };
}

function midpoint(a: EdgeCurvePoint, b: EdgeCurvePoint) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

export function nudgeEdgeBend(
  manual: EdgeRoutingOverride | undefined,
  rendered: EdgeCurveGeometry | undefined,
  delta: number,
) {
  const bowPx = manual?.bowPx ?? rendered?.controlPointDistancesPx[0];
  const bowT =
    manual?.bowT ??
    (manual?.bowPx !== undefined ? 0.5 : rendered?.controlPointWeights[0]);
  if (bowPx === undefined || bowT === undefined) return null;
  return { bowPx: clampBow(bowPx + delta), bowT };
}

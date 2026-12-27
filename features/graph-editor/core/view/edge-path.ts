import type { EdgeCurvePoint } from "../layout/edge-route-geometry";

export function svgPoint({ x, y }: EdgeCurvePoint) {
  return `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;
}

// The hitbox and preview choose different radii but use the same loop angles.
export function loopCurve(
  center: EdgeCurvePoint,
  nodeRadius: number,
  loopRadius: number,
  directionDeg: number,
  sweepDeg: number,
) {
  const direction = ((directionDeg - 90) * Math.PI) / 180;
  const sweep = (sweepDeg * Math.PI) / 180;
  const start = direction - sweep / 2;
  const end = direction + sweep / 2;
  const point = (angle: number, radius: number) => ({
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius,
  });
  return {
    start: point(start, nodeRadius),
    end: point(end, nodeRadius),
    controlA: point(start, loopRadius),
    controlB: point(end, loopRadius),
  };
}

export function loopSvgPath(
  { start, controlA, controlB, end }: ReturnType<typeof loopCurve>,
  transform?: (point: EdgeCurvePoint) => EdgeCurvePoint,
) {
  const at = (point: EdgeCurvePoint) =>
    svgPoint(transform ? transform(point) : point);
  return `M${at(start)} C${at(controlA)} ${at(controlB)} ${at(end)}`;
}

import { MAX_BOW_PX } from "../../core/graph/edge-routing-overrides";
import {
  angleInFrame,
  angleOnPaper,
  isMirrored,
  type TikzFrame,
} from "./tikz-coordinates";
import { formatNumber } from "./tikz-values";

/** Share of the chord that TikZ gives a control point at looseness 1. */
const TIKZ_CONTROL_RATIO = 0.3915;
/** Below this the bend is not visible, so the edge is written as `--`. */
const STRAIGHT_BOW_PX = 1;
const MIN_WEIGHT = 0.05;
const MAX_WEIGHT = 0.95;
const MIN_LOOP_SWEEP = 20;
const MAX_LOOP_SWEEP = 180;

/** A bend with one control point, measured like the routes of the canvas. */
export type CanvasBend = { bowPx: number; weight: number };
export type CanvasLoop = { directionDeg: number; sweepDeg: number };

type Point = { x: number; y: number };

/** How a TikZ `to` leaves and enters; angles from the chord, left positive. */
export type TikzTangents = {
  out: number;
  in: number;
  outLooseness: number;
  inLooseness: number;
  outRange: readonly [min: number, max: number];
  inRange: readonly [min: number, max: number];
  /** TikZ measures `relative` angles between the borders, not the centres. */
  relative: boolean;
};

export const DEFAULT_TIKZ_TANGENTS: TikzTangents = {
  out: 0,
  in: 0,
  outLooseness: 1,
  inLooseness: 1,
  outRange: [0, Infinity],
  inRange: [0, Infinity],
  relative: false,
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (angle: number) => (angle * 180) / Math.PI;

/** Folds an angle into (-180, 180]. */
export function signedAngle(angle: number) {
  const folded = ((angle % 360) + 360) % 360;
  return folded > 180 ? folded - 360 : folded;
}

const positiveAngle = (angle: number) => ((angle % 360) + 360) % 360;

/**
 * The curve TikZ draws between two borders `radius` away from the ends of a
 * chord, and where its tangents meet. The chord runs along x, and y points to
 * its left.
 */
function tikzCurve(chord: number, radius: number, tangents: TikzTangents) {
  let out = radians(tangents.out);
  let into = radians(tangents.in);
  const start = { x: radius * Math.cos(out), y: radius * Math.sin(out) };
  const end = {
    x: chord - radius * Math.cos(into),
    y: radius * Math.sin(into),
  };
  const tilt =
    tangents.relative && end.x > start.x
      ? Math.atan2(end.y - start.y, end.x - start.x)
      : 0;
  out += tilt;
  into -= tilt;
  const reach = TIKZ_CONTROL_RATIO * distance(start, end);
  const clampLength = (
    looseness: number,
    [min, max]: readonly [number, number],
  ) => Math.min(max, Math.max(min, reach * looseness));
  const outLength = clampLength(tangents.outLooseness, tangents.outRange);
  const inLength = clampLength(tangents.inLooseness, tangents.inRange);
  const cubic: Cubic = [
    start,
    {
      x: start.x + outLength * Math.cos(out),
      y: start.y + outLength * Math.sin(out),
    },
    {
      x: end.x - inLength * Math.cos(into),
      y: end.y + inLength * Math.sin(into),
    },
    end,
  ];
  return {
    cubic,
    control: tilt
      ? meetingPoint(start, out, end, into)
      : meetingPoint({ x: 0, y: 0 }, out, { x: chord, y: 0 }, into),
  };
}

/** Where a line leaving at `out` meets one that arrives at `into` from above. */
function meetingPoint(
  start: Point,
  out: number,
  end: Point,
  into: number,
): Point | null {
  const turn = Math.sin(out + into);
  if (Math.abs(turn) < 0.01) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const fromStart = (dx * Math.sin(into) + dy * Math.cos(into)) / turn;
  const fromEnd = (dx * Math.sin(out) - dy * Math.cos(out)) / turn;
  return fromStart > 0 && fromEnd > 0
    ? {
        x: start.x + fromStart * Math.cos(out),
        y: start.y + fromStart * Math.sin(out),
      }
    : null;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

type Cubic = readonly [Point, Point, Point, Point];

const cubicPoint = ([a, b, c, d]: Cubic, t: number): Point => {
  const u = 1 - t;
  const mix = (key: "x" | "y") =>
    u ** 3 * a[key] +
    3 * u * u * t * b[key] +
    3 * u * t * t * c[key] +
    t ** 3 * d[key];
  return { x: mix("x"), y: mix("y") };
};

/** How far a curve with one control point strays from a TikZ curve. */
function bendError(curve: Cubic, control: Point) {
  let error = 0;
  for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const point = cubicPoint(curve, t);
    const u = 1 - t;
    const x = u * u * curve[0].x + 2 * u * t * control.x + t * t * curve[3].x;
    const y = u * u * curve[0].y + 2 * u * t * control.y + t * t * curve[3].y;
    error = Math.max(error, Math.hypot(point.x - x, point.y - y));
  }
  return error;
}

export type FittedBend = {
  /** Distance of the control point to the left of the chord. */
  height: number;
  weight: number;
  /** Whether the canvas can draw the curve as TikZ does. */
  exact: boolean;
};

/** Finds the one-control bend that comes closest to a TikZ curve. */
function fitCurve(
  chord: number,
  curve: Cubic,
  tangent: Point | null,
  tolerance: number,
): FittedBend {
  const middle = cubicPoint(curve, 0.5);
  const through = {
    x: 2 * middle.x - (curve[0].x + curve[3].x) / 2,
    y: 2 * middle.y - (curve[0].y + curve[3].y) / 2,
  };
  const tangentError = tangent ? bendError(curve, tangent) : Infinity;
  const throughError = bendError(curve, through);
  const control =
    tangent && (tangentError <= tolerance || tangentError <= throughError)
      ? tangent
      : through;
  const weight = control.x / chord;
  return {
    height: control.y,
    weight,
    exact:
      Math.min(tangentError, throughError) <= tolerance &&
      Math.abs(weight - clampWeight(weight)) < 0.01,
  };
}

const clampWeight = (weight: number) =>
  Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, weight));

const curveTolerance = (chord: number, radius: number) =>
  Math.max(radius / 6, chord * 0.03);

export function bendFromTangents(
  chord: number,
  radius: number,
  tangents: TikzTangents,
): FittedBend {
  const out = signedAngle(tangents.out);
  const into = signedAngle(tangents.in);
  if (Math.abs(out) < 0.01 && Math.abs(into) < 0.01)
    return { height: 0, weight: 0.5, exact: true };
  const { cubic, control } = tikzCurve(chord, radius, {
    ...tangents,
    out,
    in: into,
  });
  if (control && isOwnCurve(cubic, control, radius / 6))
    return { height: control.y, weight: control.x / chord, exact: true };
  return fitCurve(chord, cubic, control, curveTolerance(chord, radius));
}

/**
 * How far the control points of a cubic lie from its ends when it draws the
 * canvas curve with the given control point: two thirds of the way.
 */
const cubicReach = (end: Point, control: Point) =>
  (2 / 3) * distance(end, control);

/**
 * Whether `bendOptions` would write a curve for this control point. It also
 * holds for control points inside a node, which no fit would find again.
 */
function isOwnCurve(curve: Cubic, control: Point, tolerance: number) {
  const [start, first, second, end] = curve;
  return (
    Math.abs(distance(start, first) - cubicReach(start, control)) <=
      tolerance &&
    Math.abs(distance(end, second) - cubicReach(end, control)) <= tolerance
  );
}

/** Reads `.. controls (a) and (b) ..`; points along the chord, y to its left. */
export function bendFromControls(
  chord: number,
  radius: number,
  first: Point,
  second: Point,
): FittedBend {
  const out = Math.atan2(first.y, first.x);
  const into = Math.atan2(second.y, chord - second.x);
  const start = { x: radius * Math.cos(out), y: radius * Math.sin(out) };
  const end = {
    x: chord - radius * Math.cos(into),
    y: radius * Math.sin(into),
  };
  if (Math.abs(first.y) < 1e-6 && Math.abs(second.y) < 1e-6)
    return { height: 0, weight: 0.5, exact: true };
  return fitCurve(
    chord,
    [start, first, second, end],
    meetingPoint({ x: 0, y: 0 }, out, { x: chord, y: 0 }, into),
    curveTolerance(chord, radius),
  );
}

export function sameBend(a: CanvasBend, b: CanvasBend, chordPx: number) {
  if (
    Math.abs(a.bowPx) < STRAIGHT_BOW_PX * 1.5 &&
    Math.abs(b.bowPx) < STRAIGHT_BOW_PX * 1.5
  )
    return true;
  // The flatter a curve is, the less it changes when its control point slides.
  const nearEnd = Math.min(b.weight, 1 - b.weight) * chordPx;
  const slide = Math.max(3, nearEnd / Math.abs(b.bowPx));
  return (
    Math.abs(a.bowPx - b.bowPx) <= 1.5 &&
    Math.abs(a.weight - b.weight) * chordPx <= slide
  );
}

export function sameLoop(a: CanvasLoop, b: CanvasLoop) {
  return (
    Math.abs(signedAngle(a.directionDeg - b.directionDeg)) <= 1 &&
    Math.abs(clampSweep(a.sweepDeg) - clampSweep(b.sweepDeg)) <= 1
  );
}

/** Loops can be fixed at these sweeps; the canvas squeezes others further. */
const clampSweep = (sweep: number) =>
  Math.min(MAX_LOOP_SWEEP, Math.max(MIN_LOOP_SWEEP, sweep));

/** The bend as the canvas stores it, within the limits it can draw. */
export function toCanvasBend(bend: FittedBend, pxPerCm: number): CanvasBend {
  const bowPx = Math.min(
    MAX_BOW_PX,
    Math.max(-MAX_BOW_PX, -bend.height * pxPerCm),
  );
  return Math.abs(bowPx) < STRAIGHT_BOW_PX
    ? { bowPx: 0, weight: 0.5 }
    : {
        bowPx: Math.round(bowPx * 100) / 100,
        weight:
          Math.abs(bend.weight - 0.5) < 0.004
            ? 0.5
            : Math.round(clampWeight(bend.weight) * 1000) / 1000,
      };
}

/** How an edge lies on the paper. */
export type EdgePlacement = {
  chordPx: number;
  /** From its start to its end, counterclockwise from the right. */
  directionDeg: number;
  /** The coordinate system in which its options are read. */
  frame: TikzFrame;
};

/** The `to` options that draw a bend of the canvas; none for a straight edge. */
export function bendOptions(
  bend: CanvasBend,
  { chordPx, directionDeg, frame }: EdgePlacement,
  radiusPx: number,
): string[] {
  const height = Math.abs(bend.bowPx);
  if (chordPx < 1 || height < STRAIGHT_BOW_PX) return [];
  const side = bend.bowPx < 0 ? 1 : -1;
  const weight =
    Math.abs(bend.weight - 0.5) * chordPx <= 1.5 ? 0.5 : bend.weight;
  const control = { x: weight * chordPx, y: height };
  const out = degrees(Math.atan2(height, control.x));
  const into = degrees(Math.atan2(height, chordPx - control.x));
  const isEven = weight === 0.5;
  const local = (angle: number) => signedAngle(angleInFrame(frame, angle));
  const leaving = isEven ? out : local(directionDeg + side * out);
  const arriving = isEven ? into : local(directionDeg + 180 - side * into);
  const turnFrom = (angle: number, base: number) =>
    side * signedAngle(angleOnPaper(frame, angle) - base);

  let decimals = 0;
  for (; decimals < 3; decimals += 1) {
    const first = Number(leaving.toFixed(decimals));
    const second = Number(arriving.toFixed(decimals));
    const written = meetingPoint(
      { x: 0, y: 0 },
      radians(isEven ? first : turnFrom(first, directionDeg)),
      { x: chordPx, y: 0 },
      radians(isEven ? second : -turnFrom(second, directionDeg + 180)),
    );
    if (
      written &&
      Math.abs(written.y - height) <= 0.75 &&
      Math.abs(written.x - control.x) <= 1.5
    )
      break;
  }
  const isLeft = side > 0 !== isMirrored(frame);
  const options = isEven
    ? [`bend ${isLeft ? "left" : "right"}=${formatNumber(out, decimals)}`]
    : [
        `out=${formatNumber(leaving, decimals)}`,
        `in=${formatNumber(arriving, decimals)}`,
      ];

  const { cubic } = tikzCurve(chordPx, radiusPx, {
    ...DEFAULT_TIKZ_TANGENTS,
    out,
    in: into,
  });
  // Stricter than `curveTolerance`, so that reading it back finds this bend.
  if (bendError(cubic, control) <= Math.max(radiusPx / 8, chordPx * 0.01))
    return options;
  const reach = TIKZ_CONTROL_RATIO * distance(cubic[0], cubic[3]);
  const looseness = (end: Point) => cubicReach(end, control) / reach;
  const first = formatNumber(looseness(cubic[0]), 2);
  const second = formatNumber(looseness(cubic[3]), 2);
  return first === second
    ? [...options, `looseness=${first}`]
    : [...options, `out looseness=${first}`, `in looseness=${second}`];
}

export function loopFromAngles(out: number, into: number): CanvasLoop {
  const turn = positiveAngle(out - into);
  const sweep = turn <= 180 ? turn : 360 - turn;
  const direction = (turn <= 180 ? into : out) + sweep / 2;
  return {
    directionDeg: signedAngle(90 - direction),
    sweepDeg: clampSweep(sweep),
  };
}

/** The angles at which a loop leaves its node and comes back. */
export function loopAngles(loop: CanvasLoop, frame: TikzFrame): string[] {
  const direction = 90 - loop.directionDeg;
  const angle = (paper: number) =>
    formatNumber(positiveAngle(angleInFrame(frame, paper)), 1);
  return [
    `out=${angle(direction + loop.sweepDeg / 2)}`,
    `in=${angle(direction - loop.sweepDeg / 2)}`,
  ];
}

export function loopOptions(
  loop: CanvasLoop,
  frame: TikzFrame,
  distanceMm: number,
): string[] {
  return [
    "loop",
    ...loopAngles(loop, frame),
    `min distance=${formatNumber(distanceMm, 1)}mm`,
  ];
}

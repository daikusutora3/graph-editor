import type { TikzOption } from "./tikz-source";
import {
  evaluateTikzLength,
  evaluateTikzNumber,
  evaluateTikzValue,
} from "./tikz-values";

export type TikzPoint = { x: number; y: number };

/** Maps what is written in the text to centimetres on paper, y upwards. */
export type TikzFrame = {
  /** x' = a·x + c·y + e, y' = b·x + d·y + f */
  matrix: readonly [number, number, number, number, number, number];
  xVector: TikzPoint;
  yVector: TikzPoint;
};

export const BASE_FRAME: TikzFrame = {
  matrix: [1, 0, 0, 1, 0, 0],
  xVector: { x: 1, y: 0 },
  yVector: { x: 0, y: 1 },
};

type Matrix = TikzFrame["matrix"];

function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}

export function applyFrame({ matrix }: TikzFrame, point: TikzPoint): TikzPoint {
  const [a, b, c, d, e, f] = matrix;
  return {
    x: a * point.x + c * point.y + e,
    y: b * point.x + d * point.y + f,
  };
}

/** The direction on paper of an angle written inside the frame. */
export function angleOnPaper({ matrix }: TikzFrame, angle: number) {
  const [a, b, c, d] = matrix;
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  return (Math.atan2(b * cos + d * sin, a * cos + c * sin) * 180) / Math.PI;
}

/** The angle to write inside the frame for a direction on paper. */
export function angleInFrame({ matrix }: TikzFrame, angle: number) {
  const [a, b, c, d] = matrix;
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const side = isMirrored({ matrix }) ? -1 : 1;
  return (
    (Math.atan2(side * (a * sin - b * cos), side * (d * cos - c * sin)) * 180) /
    Math.PI
  );
}

/** Whether left and right change places inside the frame. */
export function isMirrored({
  matrix: [a, b, c, d],
}: Pick<TikzFrame, "matrix">) {
  return a * d - b * c < 0;
}

/** Undoes `applyFrame`, or null where the frame flattens everything. */
function removeFrame(
  { matrix: [a, b, c, d, e, f] }: TikzFrame,
  point: TikzPoint,
): TikzPoint | null {
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-9) return null;
  const dx = point.x - e;
  const dy = point.y - f;
  return {
    x: (d * dx - c * dy) / determinant,
    y: (a * dy - b * dx) / determinant,
  };
}

/** The numbers to write between the parentheses, or null if none fit. */
export function coordinateInFrame(
  frame: TikzFrame,
  point: TikzPoint,
): TikzPoint | null {
  const { xVector, yVector } = frame;
  const unit = xVector.x * yVector.y - xVector.y * yVector.x;
  const inner = removeFrame(frame, point);
  if (!inner || Math.abs(unit) < 1e-9) return null;
  const { x, y } = inner;
  return {
    x: (yVector.y * x - yVector.x * y) / unit,
    y: (xVector.x * y - xVector.y * x) / unit,
  };
}

/** Rewrites `canvas cs:x=1cm,y=2cm` and the like as `1cm,2cm`. */
function shortenPosition(content: string) {
  const [, system, list] =
    /^(canvas|xyz|canvas polar|xyz polar|xy polar) cs:(.*)$/.exec(content) ??
    [];
  if (!system || !list) return content;
  const values = new Map(
    splitTopLevel(list, ",").map((part) => {
      const [key = "", ...value] = part.split("=");
      return [key.trim(), value.join("=").trim()];
    }),
  );
  const read = (key: string) => values.get(key);
  if (!system.endsWith("polar"))
    return ["x", "y", "z"]
      .filter((key) => key !== "z" || values.has(key))
      .map((key) => read(key) ?? "0")
      .join(",");
  const across = read("x radius") ?? read("radius") ?? "0";
  const up = read("y radius") ?? read("radius") ?? "0";
  return `${read("angle") ?? "0"}:${across} and ${up}`;
}

/**
 * A position from `x,y`, `x,y,z` or `angle:radius`, before the frame's matrix.
 * Numbers without a unit count along the frame's x and y vectors.
 */
export function readPosition(
  source: string,
  { xVector, yVector }: TikzFrame,
): TikzPoint | null {
  const content = shortenPosition(source);
  const parts = splitTopLevel(content, ",");
  if (parts.length === 2 || parts.length === 3) {
    const values = parts.map((part) => evaluateTikzValue(part.trim()));
    const [x, y, z] = values;
    if (!x || !y || (parts.length === 3 && !z)) return null;
    const depth = (z?.value ?? 0) * -0.385;
    return {
      x:
        depth +
        (x.hasUnit ? x.value : x.value * xVector.x) +
        (y.hasUnit ? 0 : y.value * yVector.x),
      y:
        depth +
        (y.hasUnit ? y.value : y.value * yVector.y) +
        (x.hasUnit ? 0 : x.value * xVector.y),
    };
  }
  const polar = splitTopLevel(content, ":");
  if (polar.length !== 2) return null;
  const angle = readAngle(polar[0]!.trim());
  const radii = polar[1]!
    .split(/\band\b/)
    .map((part) => evaluateTikzValue(part.trim()));
  const first = radii[0];
  const second = radii[1] ?? first;
  if (angle === null || !first || !second || radii.length > 2) return null;
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  if (first.hasUnit) return { x: first.value * cos, y: second.value * sin };
  return {
    x: first.value * cos * xVector.x + second.value * sin * yVector.x,
    y: first.value * cos * xVector.y + second.value * sin * yVector.y,
  };
}

const ANGLES: Record<string, number> = {
  right: 0,
  "above right": 45,
  "north east": 45,
  east: 0,
  up: 90,
  above: 90,
  north: 90,
  "above left": 135,
  "north west": 135,
  left: 180,
  west: 180,
  "below left": 225,
  "south west": 225,
  down: 270,
  below: 270,
  south: 270,
  "below right": 315,
  "south east": 315,
};

export function readAngle(source: string) {
  return Object.hasOwn(ANGLES, source)
    ? ANGLES[source]!
    : evaluateTikzNumber(source);
}

export function splitTopLevel(text: string, separator: string) {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === "\\") index += 1;
    else if (character === "{" || character === "(") depth += 1;
    else if (character === "}" || character === ")") depth -= 1;
    else if (character === separator && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

const withoutParentheses = (source: string) =>
  source.trim().replace(/^\((.*)\)$/, "$1");

const shiftBy = ({ x, y }: TikzPoint): Matrix => [1, 0, 0, 1, x, y];

function turnBy(degrees: number): Matrix {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [cos, sin, -sin, cos, 0, 0];
}

/**
 * Applies `scale`, `shift`, `x=…` and similar keys; null for any other key.
 * `findNamed` tells where on paper a name such as `a` stands.
 */
export function transformFrame(
  frame: TikzFrame,
  option: TikzOption,
  findNamed: (name: string) => TikzPoint | null = () => null,
): TikzFrame | null {
  const { key, value } = option;
  if (value === null) return null;
  const compose = (...matrices: Matrix[]) => ({
    ...frame,
    matrix: matrices.reduce(multiply, frame.matrix),
  });
  const findPoint = (source: string) => {
    const content = withoutParentheses(source);
    const written = readPosition(content, frame);
    const named = written ? null : findNamed(content);
    return named ? removeFrame(frame, named) : written;
  };
  switch (key) {
    case "scale":
    case "xscale":
    case "yscale": {
      const factor = evaluateTikzNumber(value);
      if (!factor) return frame;
      return compose([
        key === "yscale" ? 1 : factor,
        0,
        0,
        key === "xscale" ? 1 : factor,
        0,
        0,
      ]);
    }
    case "rotate":
      return compose(turnBy(evaluateTikzNumber(value) ?? 0));
    case "xslant":
      return compose([1, 0, evaluateTikzNumber(value) ?? 0, 1, 0, 0]);
    case "yslant":
      return compose([1, evaluateTikzNumber(value) ?? 0, 0, 1, 0, 0]);
    case "rotate around":
    case "scale around": {
      const [amount = "", ...place] = splitTopLevel(value, ":");
      const number = evaluateTikzNumber(amount.trim());
      const point = findPoint(place.join(":"));
      if (!point || !number) return frame;
      return compose(
        shiftBy(point),
        key === "rotate around" ? turnBy(number) : [number, 0, 0, number, 0, 0],
        shiftBy({ x: -point.x, y: -point.y }),
      );
    }
    case "cm": {
      const parts = splitTopLevel(value, ",");
      const [a, b, c, d] = parts.slice(0, 4).map(evaluateTikzNumber);
      const point = findPoint(parts.slice(4).join(","));
      const isComplete = [a, b, c, d].every((part) => typeof part === "number");
      return isComplete && point
        ? compose([a!, b!, c!, d!, point.x, point.y])
        : frame;
    }
    case "xshift":
      return compose(shiftBy({ x: evaluateTikzLength(value) ?? 0, y: 0 }));
    case "yshift":
      return compose(shiftBy({ x: 0, y: evaluateTikzLength(value) ?? 0 }));
    case "shift": {
      const point = findPoint(value);
      return point ? compose(shiftBy(point)) : frame;
    }
    case "x":
    case "y": {
      const vector = value.startsWith("(")
        ? readPosition(withoutParentheses(value), BASE_FRAME)
        : key === "x"
          ? { x: evaluateTikzLength(value) ?? 0, y: 0 }
          : { x: 0, y: evaluateTikzLength(value) ?? 0 };
      if (!vector || (vector.x === 0 && vector.y === 0)) return frame;
      return key === "x"
        ? { ...frame, xVector: vector }
        : { ...frame, yVector: vector };
    }
    default:
      return null;
  }
}

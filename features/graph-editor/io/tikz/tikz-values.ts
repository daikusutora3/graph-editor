const CM_PER_PT = 2.54 / 72.27;

const UNIT_CM: Record<string, number> = {
  cm: 1,
  mm: 0.1,
  in: 2.54,
  pt: CM_PER_PT,
  bp: 2.54 / 72,
  pc: 12 * CM_PER_PT,
  em: 10 * CM_PER_PT,
  ex: 4.31 * CM_PER_PT,
  dd: (1238 / 1157) * CM_PER_PT,
  cc: 12 * (1238 / 1157) * CM_PER_PT,
  sp: CM_PER_PT / 65536,
};

/** A number, in centimetres when it was written with a unit. */
export type TikzValue = { value: number; hasUnit: boolean };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

const FUNCTIONS: Record<string, (...values: number[]) => number> = {
  sin: (value) => Math.sin(toRadians(value)),
  cos: (value) => Math.cos(toRadians(value)),
  tan: (value) => Math.tan(toRadians(value)),
  asin: (value) => toDegrees(Math.asin(value)),
  acos: (value) => toDegrees(Math.acos(value)),
  atan: (value) => toDegrees(Math.atan(value)),
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  int: Math.trunc,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  pow: (base, exponent) => base ** exponent,
  min: Math.min,
  max: Math.max,
  mod: (value, divisor) => value % divisor,
  Mod: (value, divisor) => ((value % divisor) + divisor) % divisor,
  div: (value, divisor) => Math.trunc(value / divisor),
  veclen: (x, y) => Math.hypot(x, y),
};

/** Evaluates what pgfmath accepts in coordinates, or returns null. */
export function evaluateTikzValue(source: string): TikzValue | null {
  if (source.length > 400) return null;
  let index = 0;
  const peek = () => {
    while (source[index] === " ") index += 1;
    return source[index];
  };

  function primary(depth: number): TikzValue | null {
    if (depth > 40) return null;
    const character = peek();
    if (character === "-" || character === "+") {
      index += 1;
      const operand = power(depth + 1);
      return operand && character === "-"
        ? { ...operand, value: -operand.value }
        : operand;
    }
    if (character === "(" || character === "{") {
      index += 1;
      const inner = sum(depth + 1);
      if (!inner || peek() !== (character === "(" ? ")" : "}")) return null;
      index += 1;
      return inner;
    }
    const digits = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/.exec(
      source.slice(index, index + 40),
    );
    if (digits) {
      index += digits[0].length;
      const value = Number(digits[0]);
      peek();
      const unit = /^[a-z]{2}(?![a-zA-Z(])/.exec(
        source.slice(index, index + 3),
      );
      const scale = unit ? UNIT_CM[unit[0]] : undefined;
      if (unit && scale !== undefined) {
        index += 2;
        return { value: value * scale, hasUnit: true };
      }
      return { value, hasUnit: false };
    }
    const word = /^[a-zA-Z]+/.exec(source.slice(index, index + 20))?.[0];
    if (!word) return null;
    index += word.length;
    if (word === "pi") return { value: Math.PI, hasUnit: false };
    if (word === "e") return { value: Math.E, hasUnit: false };
    const call = Object.hasOwn(FUNCTIONS, word) ? FUNCTIONS[word] : undefined;
    if (!call || peek() !== "(") return null;
    const values: number[] = [];
    let hasUnit = false;
    do {
      index += 1;
      const argument = sum(depth + 1);
      if (!argument) return null;
      values.push(argument.value);
      hasUnit ||= argument.hasUnit;
    } while (peek() === ",");
    if (peek() !== ")") return null;
    index += 1;
    return { value: call(...values), hasUnit };
  }

  function power(depth: number): TikzValue | null {
    const base = primary(depth);
    if (!base || peek() !== "^") return base;
    index += 1;
    const exponent = primary(depth + 1);
    return exponent && { ...base, value: base.value ** exponent.value };
  }

  function product(depth: number): TikzValue | null {
    let left = power(depth);
    while (left && (peek() === "*" || peek() === "/")) {
      const divide = source[index] === "/";
      index += 1;
      const right = power(depth);
      if (!right) return null;
      left = {
        value: divide ? left.value / right.value : left.value * right.value,
        hasUnit: left.hasUnit || right.hasUnit,
      };
    }
    return left;
  }

  function sum(depth: number): TikzValue | null {
    let left = product(depth);
    while (left && (peek() === "+" || peek() === "-")) {
      const sign = source[index] === "-" ? -1 : 1;
      index += 1;
      const right = product(depth);
      if (!right) return null;
      const hasUnit: boolean = left.hasUnit || right.hasUnit;
      const inCm = (operand: TikzValue) =>
        hasUnit && !operand.hasUnit ? operand.value * CM_PER_PT : operand.value;
      left = { value: inCm(left) + sign * inCm(right), hasUnit };
    }
    return left;
  }

  const result = sum(0);
  return result && peek() === undefined && Number.isFinite(result.value)
    ? result
    : null;
}

/** A length in centimetres; a plain number counts as points, as in pgfmath. */
export function evaluateTikzLength(source: string) {
  const result = evaluateTikzValue(source);
  return result && (result.hasUnit ? result.value : result.value * CM_PER_PT);
}

export function evaluateTikzNumber(source: string) {
  const result = evaluateTikzValue(source);
  return result && (result.hasUnit ? result.value / CM_PER_PT : result.value);
}

/** Writes a number without trailing zeros or a negative zero. */
export function formatNumber(value: number, decimals: number) {
  const rounded = Number(value.toFixed(decimals));
  return String(rounded === 0 ? 0 : rounded);
}

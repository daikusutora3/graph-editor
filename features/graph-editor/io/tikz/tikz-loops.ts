import {
  findClosing,
  skipTrivia,
  splitRange,
  type SourceRange,
} from "./tikz-source";
import { evaluateTikzNumber, formatNumber } from "./tikz-values";

export const MAX_LOOP_ITEMS = 5_000;

export type ForeachLoop = {
  variables: string[];
  counter: { name: string; first: number } | null;
  /** `\x as \y using expression` */
  computed: { name: string; expression: string }[];
  /** `remember=\x as \y (initially 1)` */
  remembered: { name: string; from: string; first: string }[];
  items: string[];
  body: SourceRange;
  end: number;
};

/** Reads `\foreach \x/\y in {…} …`, starting after the command name. */
export function readForeach(
  text: string,
  from: number,
  end: number,
  macros: ReadonlyMap<string, string>,
): ForeachLoop | null {
  const keyword = /\sin\s*(?=[{\\])/g;
  keyword.lastIndex = from;
  const match = keyword.exec(text);
  if (!match || match.index >= end) return null;
  const header = text.slice(from, match.index);
  const variables = [
    ...header.replace(/\[[^\]]*\]/g, "").matchAll(/\\([a-zA-Z]+)/g),
  ].map((variable) => variable[1]!);
  if (variables.length === 0) return null;
  const count = /\bcount\s*=\s*\\([a-zA-Z]+)(?:\s+from\s+(-?\d+))?/.exec(
    header,
  );
  const computed = [
    ...header.matchAll(
      /\bas\s*\\([a-zA-Z]+)\s+using\s+(?:\{([^{}]*)\}|([^,\]]+))/g,
    ),
  ].map((found) => ({
    name: found[1]!,
    expression: (found[2] ?? found[3] ?? "").trim(),
  }));

  const remembered = [
    ...header.matchAll(
      /\bremember\s*=\s*\\([a-zA-Z]+)\s+as\s*\\([a-zA-Z]+)(?:\s*\(initially\s+([^()]*)\))?/g,
    ),
  ].map((found) => ({
    from: found[1]!,
    name: found[2]!,
    first: found[3]?.trim() ?? "",
  }));

  const listStart = skipTrivia(text, match.index + match[0].length, end);
  let list: string;
  let bodyStart: number;
  if (text[listStart] === "{") {
    const close = findClosing(text, listStart + 1, "}", end);
    if (close < 0) return null;
    list = text.slice(listStart + 1, close);
    bodyStart = close + 1;
  } else {
    const name = /^\\([a-zA-Z]+)/.exec(text.slice(listStart, listStart + 60));
    const value = name && macros.get(name[1]!);
    if (!name || value === undefined || value === null) return null;
    list = value;
    bodyStart = listStart + name[0].length;
  }
  const items = expandItems(
    splitRange(list, { start: 0, end: list.length }, ",").map((range) =>
      list.slice(range.start, range.end),
    ),
  );
  const body = foreachBody(text, bodyStart, end);
  if (!items || !body) return null;
  return {
    variables,
    counter: count ? { name: count[1]!, first: Number(count[2] ?? 1) } : null,
    computed,
    remembered,
    items,
    ...body,
  };
}

function foreachBody(
  text: string,
  from: number,
  end: number,
): { body: SourceRange; end: number } | null {
  const start = skipTrivia(text, from, end);
  if (text[start] === "{") {
    const close = findClosing(text, start + 1, "}", end);
    return close < 0
      ? null
      : { body: { start: start + 1, end: close }, end: close + 1 };
  }
  if (/^\\foreach(?![a-zA-Z])/.test(text.slice(start, start + 9))) {
    const list = text.indexOf("{", start);
    const close = list < 0 ? -1 : findClosing(text, list + 1, "}", end);
    const inner = close < 0 ? null : foreachBody(text, close + 1, end);
    return inner && { body: { start, end: inner.end }, end: inner.end };
  }
  const semicolon = findClosing(text, start, ";", end);
  return semicolon < 0
    ? null
    : { body: { start, end: semicolon + 1 }, end: semicolon + 1 };
}

/** Writes out `1,...,5` and `a,b,...,e`, up to one item too many. */
function expandItems(items: readonly string[]): string[] | null {
  const result: string[] = [];
  for (const [index, item] of items.entries()) {
    if (item.trim() !== "...") {
      result.push(item);
      continue;
    }
    const previous = result.at(-1) ?? "";
    const last = items[index + 1] ?? "";
    const letters = [previous, last].every((part) =>
      /^[a-zA-Z]$/.test(part.trim()),
    );
    const read = (part: string) =>
      letters
        ? part.trim().charCodeAt(0)
        : (evaluateTikzNumber(part.trim()) ?? NaN);
    const start = read(previous);
    const goal = read(last);
    const before = index >= 2 ? read(result.at(-2) ?? "") : NaN;
    const step = Number.isFinite(before)
      ? start - before
      : Math.sign(goal - start);
    if (!Number.isFinite(start) || !Number.isFinite(goal)) return null;
    if (step === 0 || Math.sign(step) !== Math.sign(goal - start)) continue;
    const count = Math.min(
      MAX_LOOP_ITEMS,
      Math.floor(Math.abs((goal - start) / step) + 1e-6),
    );
    for (let position = 1; position <= count; position += 1) {
      const value = start + step * position;
      // The goal itself follows as the next item.
      if (Math.abs(value - goal) < Math.abs(step) * 1e-6) break;
      result.push(
        letters ? String.fromCharCode(value) : formatNumber(value, 6),
      );
    }
  }
  return result;
}

/** The loop's body once per item, with the variables written in. */
export function expandForeach(
  loop: ForeachLoop,
  text: string,
  macros: ReadonlyMap<string, string>,
) {
  const body = text.slice(loop.body.start, loop.body.end);
  const last = new Map(loop.remembered.map(({ first, name }) => [name, first]));
  return loop.items.map((item, index) => {
    const values = new Map([...macros, ...last]);
    const parts = loop.variables.length > 1 ? item.split("/") : [item];
    loop.variables.forEach((name, position) =>
      // TikZ repeats the last part when an item has too few.
      values.set(name, (parts[position] ?? parts.at(-1) ?? "").trim()),
    );
    if (loop.counter)
      values.set(loop.counter.name, String(loop.counter.first + index));
    for (const { name, expression } of loop.computed) {
      const value = evaluateTikzNumber(replaceMacros(expression, values));
      values.set(name, value === null ? expression : formatNumber(value, 5));
    }
    for (const { from, name } of loop.remembered)
      last.set(name, values.get(from) ?? "");
    const own = new Map(
      [...values].filter(([name, value]) => macros.get(name) !== value),
    );
    return replaceMacros(body, own);
  });
}

export type Conditional = {
  /** Null for a test that only TeX can do. */
  isMet: boolean | null;
  met: SourceRange;
  otherwise: SourceRange | null;
  end: number;
};

export const isConditional = (command: string) =>
  /^if(?!f$|thenelse$)/.test(command);

/** Reads `\ifnum … \else … \fi`, starting after the command name. */
export function readConditional(
  text: string,
  command: string,
  from: number,
  end: number,
  macros: ReadonlyMap<string, string>,
): Conditional | null {
  const { isMet, length } = testCondition(
    command,
    text.slice(from, end),
    macros,
  );
  const start = from + length;
  const marks = /\\(if[a-zA-Z]*|else|fi)(?![a-zA-Z])/g;
  marks.lastIndex = start;
  let depth = 0;
  let otherwise: { from: number; start: number } | null = null;
  for (
    let mark = marks.exec(text);
    mark && mark.index < end;
    mark = marks.exec(text)
  ) {
    const name = mark[1]!;
    const next = mark.index + mark[0].length;
    if (isConditional(name)) depth += 1;
    else if (name === "fi" && depth > 0) depth -= 1;
    else if (name === "else" && depth === 0)
      otherwise ??= { from: mark.index, start: next };
    else if (name === "fi")
      return {
        isMet,
        met: { start, end: otherwise?.from ?? mark.index },
        otherwise: otherwise && { start: otherwise.start, end: mark.index },
        end: next,
      };
  }
  return null;
}

function testCondition(
  command: string,
  text: string,
  macros: ReadonlyMap<string, string>,
): { isMet: boolean | null; length: number } {
  if (command === "iftrue" || command === "iffalse")
    return { isMet: command === "iftrue", length: 0 };
  const test =
    command === "ifnum"
      ? /^\s*(-?\d+|\\[a-zA-Z]+)\s*([<>=])\s*(-?\d+|\\[a-zA-Z]+)\s?/.exec(text)
      : command === "ifodd"
        ? /^\s*(-?\d+|\\[a-zA-Z]+)\s?/.exec(text)
        : null;
  if (!test) return { isMet: null, length: 0 };
  const [left, right] = [test[1]!, test[3] ?? "0"].map((part) =>
    Number(replaceMacros(part, macros)),
  ) as [number, number];
  const isMet = !Number.isInteger(left + right)
    ? null
    : command === "ifodd"
      ? left % 2 !== 0
      : test[2] === "<"
        ? left < right
        : test[2] === ">"
          ? left > right
          : left === right;
  return { isMet, length: test[0].length };
}

/** A macro with arguments, as in `\newcommand{\vertex}[2]{…}`. */
export type TikzCommand = {
  arguments: number;
  /** What stands for the first argument unless it is given in brackets. */
  fallback: string | null;
  body: string;
};

/** Writes out a macro with its arguments, which start after its name. */
export function expandCommand(
  command: TikzCommand,
  text: string,
  from: number,
  end: number,
): { body: string; end: number } | null {
  const values: string[] = [];
  let index = from;
  const read = (open: "[" | "{", close: "]" | "}") => {
    const start = skipTrivia(text, index, end);
    const stop =
      text[start] === open ? findClosing(text, start + 1, close, end) : -1;
    if (stop < 0) return null;
    index = stop + 1;
    return text.slice(start + 1, stop);
  };
  if (command.fallback !== null)
    values.push(read("[", "]") ?? command.fallback);
  while (values.length < command.arguments) {
    const value = read("{", "}");
    if (value === null) return null;
    values.push(value);
  }
  const body = command.body.replace(
    /#(\d)/g,
    (_, digit: string) => values[Number(digit) - 1] ?? "",
  );
  return { body, end: index };
}

/** Writes out macros without arguments, such as `\r` after `\def\r{2}`. */
export function replaceMacros(
  text: string,
  macros: ReadonlyMap<string, string>,
) {
  if (macros.size === 0 || !text.includes("\\")) return text;
  let result = text;
  for (let depth = 0; depth < 4; depth += 1) {
    const next = result.replace(
      /\\([a-zA-Z]+)/g,
      (command, name: string) => macros.get(name) ?? command,
    );
    if (next === result) break;
    result = next;
  }
  return result;
}

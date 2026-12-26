import {
  applyFrame,
  readPosition,
  splitTopLevel,
  type TikzPoint,
} from "../tikz-coordinates";
import { replaceMacros } from "../tikz-loops";
import {
  findClosing,
  plainSource,
  skipTrivia,
  type SourceRange,
} from "../tikz-source";
import { evaluateTikzNumber } from "../tikz-values";
import type { Source, Scope, PathPoint } from "./types";
import type { ParseContext } from "./context";
import { pointEnd } from "./syntax";

/** Places that only TeX can work out. */
const TEX_PLACE = /^(?:current |intersection|[a-z ]+ cs:)|\\/;

export function middle(points: readonly TikzPoint[]): TikzPoint {
  const count = Math.max(1, points.length);
  return {
    x: points.reduce((sum, { x }) => sum + x, 0) / count,
    y: points.reduce((sum, { y }) => sum + y, 0) / count,
  };
}

/** Reads `(…)`, `+(…)` or `++(…)`; `()` stands for `from`. */
export function readPoint(
  ctx: ParseContext,
  source: Source,
  index: number,
  end: number,
  scope: Scope,
  from: PathPoint,
  base: TikzPoint,
): { point: PathPoint; end: number; isAside?: boolean } | null {
  const { text } = source;
  const plus = /^\+{0,2}/.exec(text.slice(index, index + 2))![0].length;
  const open = skipTrivia(text, index + plus, end);
  if (text[open] !== "(") {
    if (open >= end || text[open] === ";")
      ctx.diagnostics.failAt(source, "missing-target", {
        start: Math.min(open, end - 1),
        end: Math.min(open + 1, end),
      });
    else ctx.diagnostics.failUnexpected(source, open, end);
    return null;
  }
  const stop = pointEnd(text, open, end);
  if (stop < 0) {
    ctx.diagnostics.failAt(
      source,
      "unclosed",
      { start: open, end: open + 1 },
      "(",
    );
    return null;
  }
  const range = { start: index, end: stop };
  const content = plainSource(text.slice(open + 1, stop - 1));
  // `edge … ()` ends where it started.
  if (content === "") return { point: { ...from, range }, end: stop };
  const found = resolvePoint(ctx, source, content, range, scope);
  if (!found) return null;
  if (plus === 0) return { point: { ...found, range }, end: stop };
  const zero = applyFrame(scope.frame, { x: 0, y: 0 });
  return {
    point: {
      x: base.x + found.x - zero.x,
      y: base.y + found.y - zero.y,
      node: null,
      range,
    },
    end: stop,
    isAside: plus === 1,
  };
}

/** The place that the text between two parentheses stands for. */
export function resolvePoint(
  ctx: ParseContext,
  source: Source,
  written: string,
  range: SourceRange,
  scope: Scope,
): (TikzPoint & { node: number | null }) | null {
  const content = replaceMacros(written, ctx.macros).trim();
  if (content.startsWith("$"))
    return resolveSum(
      ctx,
      source,
      content.replace(/^\$|\$$/g, ""),
      range,
      scope,
    );
  if (content.startsWith("[")) {
    const close = findClosing(content, 1, "]");
    if (close > 0) {
      const inner: Scope = { ...scope, options: [] };
      ctx.applyScopeOptions(
        { text: content, loop: source.loop ?? null },
        { start: 1, end: close },
        inner,
      );
      const rest = content.slice(close + 1).trim();
      const found = resolvePoint(ctx, source, rest, range, {
        ...inner,
        frame: scope.frame,
      });
      if (!found) return null;
      const before = applyFrame(scope.frame, { x: 0, y: 0 });
      const after = applyFrame(inner.frame, { x: 0, y: 0 });
      return {
        x: found.x + after.x - before.x,
        y: found.y + after.y - before.y,
        node: null,
      };
    }
  }
  const corner = /^(.*?)\s*(\|-|-\|)\s*(.*)$/.exec(content);
  if (corner) {
    const read = (part: string) =>
      resolvePoint(ctx, source, part.replace(/^\{(.*)\}$/, "$1"), range, scope);
    const first = read(corner[1]!);
    const second = first && read(corner[3]!);
    if (!first || !second) return null;
    return corner[2] === "|-"
      ? { x: first.x, y: second.y, node: null }
      : { x: second.x, y: first.y, node: null };
  }
  if (/[,:]/.test(content)) {
    const position = readPosition(content, scope.frame);
    if (position) return { ...applyFrame(scope.frame, position), node: null };
    if (TEX_PLACE.test(content)) return guessPlace(ctx, source, range);
    if (splitTopLevel(content, ",").length > 1 || content.includes(":")) {
      ctx.diagnostics.failAt(source, "bad-position", range, `(${written})`);
      return null;
    }
  }
  const node = ctx.findNamed(content);
  if (node === null && TEX_PLACE.test(content))
    return guessPlace(ctx, source, range);
  if (node === null) {
    if (source.loop !== null || !ctx.diagnostics.failFullwidth(source, range))
      ctx.diagnostics.failUnknownNode(source, range, content.split(".")[0]!);
    return null;
  }
  const { x, y } = ctx.nodes[node]!;
  return { x, y, node };
}

/** Stands in for a place that only TeX knows: the middle of the nodes. */
function guessPlace(ctx: ParseContext, source: Source, range: SourceRange) {
  ctx.diagnostics.noticeAt(source, "not-drawn", range);
  return { ...middle(ctx.nodes), node: null };
}

/** Reads `(a)+(1,0)`, `2*(a)` and `(a)!0.5!(b)` from the calc library. */
function resolveSum(
  ctx: ParseContext,
  source: Source,
  content: string,
  range: SourceRange,
  scope: Scope,
): (TikzPoint & { node: null }) | null {
  const bad = () => {
    ctx.diagnostics.failAt(source, "bad-position", range, `($${content}$)`);
    return null;
  };
  const total = { x: 0, y: 0, node: null };
  let index = skipTrivia(content, 0);
  let isFirst = true;
  const readTerm = () => {
    if (content[index] !== "(") return bad();
    const close = pointEnd(content, index, content.length);
    if (close < 0) return bad();
    const point = resolvePoint(
      ctx,
      source,
      content.slice(index + 1, close - 1),
      range,
      scope,
    );
    index = skipTrivia(content, close);
    return point;
  };
  while (index < content.length) {
    const sign = content[index] === "-" ? -1 : 1;
    if (content[index] === "+" || content[index] === "-")
      index = skipTrivia(content, index + 1);
    else if (!isFirst) return bad();
    let factor = sign;
    if (content[index] !== "(") {
      const star = content.indexOf("*", index);
      const value =
        star < 0 ? null : evaluateTikzNumber(content.slice(index, star));
      if (value === null) return bad();
      factor *= value;
      index = skipTrivia(content, star + 1);
    }
    const start = readTerm();
    if (!start) return null;
    let place: TikzPoint = start;
    while (content[index] === "!") {
      const mark = content.indexOf("!", index + 1);
      const share =
        mark < 0
          ? null
          : evaluateTikzNumber(content.slice(index + 1, mark).trim());
      if (share === null) return bad();
      index = skipTrivia(content, mark + 1);
      const goal = readTerm();
      if (!goal) return null;
      place = {
        x: place.x + (goal.x - place.x) * share,
        y: place.y + (goal.y - place.y) * share,
      };
    }
    // Vectors such as (1,0) carry the frame's shift only once.
    const zero = applyFrame(scope.frame, { x: 0, y: 0 });
    const isVector = !isFirst && start.node === null;
    total.x += factor * (place.x - (isVector ? zero.x : 0));
    total.y += factor * (place.y - (isVector ? zero.y : 0));
    isFirst = false;
  }
  return isFirst ? bad() : total;
}

import type { TikzPoint } from "../tikz-coordinates";
import { findClosing, skipTrivia, trimRange, wordEnd } from "../tikz-source";
import type { Source, Scope, PathPoint, NodeText, Connector } from "./types";
import type { ParseContext } from "./context";
import { pointEnd } from "./syntax";
import { readPoint } from "./points";

/** Reads `--`, `to[…]`, `edge[…]`, `.. controls …` or `|-`. */
export function readConnector(
  ctx: ParseContext,
  source: Source,
  index: number,
  end: number,
  scope: Scope,
  base: TikzPoint,
): Connector | null | "failed" {
  const { text } = source;
  const connector = (kind: Connector["kind"], stop: number): Connector => ({
    kind,
    range: { start: index, end: stop },
    lists: [],
    controls: null,
    fromTarget: false,
    labels: [],
  });
  if (text.startsWith("--", index)) return connector("line", index + 2);
  if (text.startsWith("|-", index) || text.startsWith("-|", index))
    return connector("corner", index + 2);
  if (text.startsWith("..", index)) {
    const word = skipTrivia(text, index + 2, end);
    if (!text.startsWith("controls", word)) return null;
    const start: PathPoint = {
      ...base,
      node: null,
      range: { start: word, end: word },
    };
    const first = readPoint(
      ctx,
      source,
      skipTrivia(text, word + 8, end),
      end,
      scope,
      start,
      base,
    );
    if (!first) return "failed";
    let next = skipTrivia(text, first.end, end);
    let second = first;
    let fromTarget = false;
    if (text.startsWith("and", next)) {
      const from = skipTrivia(text, next + 3, end);
      // Behind a `+`, the second point counts from the end of the curve.
      fromTarget = text[from] === "+";
      const point = readPoint(ctx, source, from, end, scope, start, {
        x: 0,
        y: 0,
      });
      if (!point) return "failed";
      second = point;
      next = skipTrivia(text, point.end, end);
    }
    if (!text.startsWith("..", next)) {
      ctx.diagnostics.failUnexpected(source, next, end);
      return "failed";
    }
    return {
      ...connector("curve", next + 2),
      controls: [first.point, second.point],
      fromTarget,
    };
  }
  const stop = wordEnd(text, index);
  const word = text.slice(index, stop);
  if (word !== "to" && word !== "edge") return null;
  const result = connector(word, stop);
  const bracket = skipTrivia(text, stop, end);
  if (text[bracket] !== "[") return result;
  const close = findClosing(text, bracket + 1, "]", end);
  if (close < 0) {
    ctx.diagnostics.failAt(
      source,
      "unclosed",
      { start: bracket, end: bracket + 1 },
      "[",
    );
    return "failed";
  }
  result.lists.push(ctx.readList(source, bracket + 1, close));
  return result;
}

/** Reads the labels and the target after `edge[…]`. */
export function readEdgeTarget(
  ctx: ParseContext,
  source: Source,
  connector: Connector,
  end: number,
  scope: Scope,
  from: PathPoint,
  base: TikzPoint,
) {
  const { text } = source;
  let index = connectorEnd(connector);
  while (true) {
    index = skipTrivia(text, index, end);
    const stop = wordEnd(text, index);
    const word = text.slice(index, stop);
    if (word === "node" || word === "coordinate") {
      const node = readNodeText(ctx, source, stop, end, word !== "node");
      if (!node) return null;
      if (word === "node") connector.labels.push(node);
      index = node.range.end;
      continue;
    }
    if (text[index] === "(" || text[index] === "+")
      return readPoint(ctx, source, index, end, scope, from, base);
    if (index >= end || text[index] === ";")
      ctx.diagnostics.failAt(source, "missing-target", {
        start: Math.min(index, end - 1),
        end: Math.min(index + 1, end),
      });
    else ctx.diagnostics.failUnexpected(source, index, end);
    return null;
  }
}

/** Reads `[…] (name) at (…) {text}`, in any order, after `node`. */
export function readNodeText(
  ctx: ParseContext,
  source: Source,
  from: number,
  end: number,
  coordinate: boolean,
): NodeText | null {
  const { text } = source;
  const node: NodeText = {
    range: { start: from, end: from },
    head: from,
    lists: [],
    name: null,
    position: null,
    content: null,
  };
  const word = text.lastIndexOf("node", from);
  node.range.start = coordinate
    ? from - "coordinate".length
    : from - (from - word === 4 ? 4 : 0);
  let index = from;
  while (true) {
    const next = skipTrivia(text, index, end);
    const character = text[next];
    if (character === "[") {
      const close = findClosing(text, next + 1, "]", end);
      if (close < 0) {
        ctx.diagnostics.failAt(
          source,
          "unclosed",
          { start: next, end: next + 1 },
          "[",
        );
        return null;
      }
      node.lists.push(ctx.readList(source, next + 1, close));
      index = close + 1;
    } else if (character === "(") {
      const close = findClosing(text, next + 1, ")", end);
      if (close < 0) {
        ctx.diagnostics.failAt(
          source,
          "unclosed",
          { start: next, end: next + 1 },
          "(",
        );
        return null;
      }
      node.name = trimRange(text, { start: next + 1, end: close });
      index = close + 1;
    } else if (/^at(?![a-zA-Z])/.test(text.slice(next, next + 3))) {
      const open = skipTrivia(text, next + 2, end);
      const close = text[open] === "(" ? pointEnd(text, open, end) : -1;
      if (close < 0) {
        if (
          !ctx.diagnostics.failFullwidth(source, { start: open, end: open + 1 })
        )
          ctx.diagnostics.failAt(source, "bad-position", {
            start: next,
            end: next + 2,
          });
        return null;
      }
      node.position = { start: open, end: close };
      index = close;
    } else if (character === "{" && !coordinate) {
      const close = findClosing(text, next + 1, "}", end);
      if (close < 0) {
        ctx.diagnostics.failAt(
          source,
          "unclosed",
          { start: next, end: next + 1 },
          "{",
        );
        return null;
      }
      node.content = { start: next + 1, end: close };
      node.range.end = close + 1;
      return node;
    } else if (coordinate) {
      node.range.end = index;
      return node;
    } else {
      if (
        !ctx.diagnostics.failFullwidth(source, { start: next, end: next + 1 })
      )
        ctx.diagnostics.failAt(source, "missing-text", {
          start: node.range.start,
          end: index,
        });
      return null;
    }
  }
}

export const connectorEnd = ({ range, lists }: Connector) =>
  lists[0] ? lists[0].range.end + 1 : range.end;

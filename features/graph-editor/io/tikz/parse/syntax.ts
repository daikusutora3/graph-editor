import type { OptionList } from "../tikz-picture";
import {
  findClosing,
  lineEnd,
  lineStart,
  skipTrivia,
  type SourceRange,
} from "../tikz-source";
import type { Source } from "./types";

export const PATH_COMMANDS = new Set([
  "path",
  "draw",
  "fill",
  "filldraw",
  "shade",
  "shadedraw",
  "pattern",
  "clip",
  "useasboundingbox",
  "node",
  "coordinate",
]);
/** Commands that can only start a statement, so a path before them is over. */
export const STATEMENT_COMMANDS = new Set([
  ...PATH_COMMANDS,
  "foreach",
  "begin",
  "end",
  "matrix",
  "graph",
  "tikzset",
  "definecolor",
  "colorlet",
]);

export const ownOptions = (lists: readonly OptionList[]) =>
  lists.flatMap((list) => list.options);

/** Where reading can go on after a mistake. */
export function nextStatement(source: Source, from: number, end: number) {
  const semicolon = findClosing(source.text, from, ";", end);
  const line = lineEnd(source.text, from, end);
  return semicolon < 0 ? line : Math.min(semicolon + 1, Math.max(line, from));
}

/** The index after the parenthesis that closes the one at `open`, or -1. */
export function pointEnd(text: string, open: number, end: number) {
  const inner = skipTrivia(text, open + 1, end);
  if (text[inner] === "$") {
    const close = text.indexOf("$)", inner + 1);
    return close < 0 || close >= end ? -1 : close + 2;
  }
  const from =
    text[inner] === "[" ? findClosing(text, inner + 1, "]", end) + 1 : open + 1;
  const close = from <= 0 ? -1 : findClosing(text, from, ")", end);
  return close < 0 ? -1 : close + 1;
}

export function isInComment(text: string, index: number) {
  return /(^|[^\\])(\\\\)*%/.test(text.slice(lineStart(text, index), index));
}

export function findCommand(
  text: string,
  pattern: RegExp,
  from: number,
): SourceRange | null {
  pattern.lastIndex = from;
  for (let match = pattern.exec(text); match; match = pattern.exec(text))
    if (!isInComment(text, match.index))
      return { start: match.index, end: match.index + match[0].length };
  return null;
}

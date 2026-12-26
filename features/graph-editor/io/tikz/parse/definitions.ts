import { readColorDefinition, readTikzColor } from "../tikz-colors";
import { replaceMacros } from "../tikz-loops";
import { defineLegacyStyle } from "../tikz-options";
import {
  findClosing,
  plainSource,
  readOptions,
  skipTrivia,
  type SourceRange,
} from "../tikz-source";
import { evaluateTikzNumber } from "../tikz-values";
import type { Source, Scope } from "./types";
import type { ParseContext } from "./context";
import { isInComment } from "./syntax";

const DEFINITION =
  /\\(tikzset|tikzstyle|definecolor|colorlet|def|newcommand|renewcommand|providecommand|pgfmathsetmacro|pgfmathtruncatemacro)(?![a-zA-Z])/y;

export function startsDefinition(text: string, index: number) {
  DEFINITION.lastIndex = index;
  return DEFINITION.test(text);
}

export function readPreamble(
  ctx: ParseContext,
  source: Source,
  end: number,
  scope: Scope,
) {
  const definitions = new RegExp(DEFINITION.source, "g");
  for (
    let match = definitions.exec(source.text);
    match && match.index < end;
    match = definitions.exec(source.text)
  ) {
    if (isInComment(source.text, match.index)) continue;
    const next = readDefinition(
      ctx,
      source,
      match[1]!,
      match.index + match[0].length,
      end,
      scope,
    );
    if (next !== null) definitions.lastIndex = next;
  }
}

/** Reads a definition command; null if it is not written as expected. */
export function readDefinition(
  ctx: ParseContext,
  source: Source,
  command: string,
  from: number,
  end: number,
  scope: Scope,
): number | null {
  const { text } = source;
  const group = (start: number): SourceRange | null => {
    const open = skipTrivia(text, start, end);
    if (text[open] !== "{") return null;
    const close = findClosing(text, open + 1, "}", end);
    return close < 0 ? null : { start: open + 1, end: close };
  };
  const contents = (range: SourceRange) =>
    plainSource(text.slice(range.start, range.end));
  const first = group(from);

  if (command === "tikzset") {
    if (!first) return null;
    ctx.applyScopeOptions(source, first, scope);
    return first.end + 1;
  }
  if (command === "tikzstyle") {
    if (!first) return null;
    const equals = skipTrivia(text, first.end + 1, end);
    const append = text.startsWith("+=", equals);
    const open = skipTrivia(text, equals + (append ? 2 : 1), end);
    const close =
      text[open] === "[" ? findClosing(text, open + 1, "]", end) : -1;
    if (close < 0) return null;
    const body = { start: open + 1, end: close };
    defineLegacyStyle(
      ctx.styles,
      contents(first),
      readOptions(text, body, source.loop !== null),
      source.loop === null ? body : null,
      append,
    );
    return close + 1;
  }
  if (command === "definecolor" || command === "colorlet") {
    const second = first && group(first.end + 1);
    if (!first || !second) return null;
    const name = contents(first);
    if (command === "colorlet") {
      const color = readTikzColor(contents(second), ctx.colors);
      if (color) ctx.colors.set(name, color);
      return second.end + 1;
    }
    const third = group(second.end + 1);
    if (!third) return null;
    const color = readColorDefinition(contents(second), contents(third));
    if (color) ctx.colors.set(name, color);
    return third.end + 1;
  }

  // \def\r{2}, \newcommand{\r}{2}, \pgfmathsetmacro\r{1+1}, \newcommand{\v}[2]{…}
  const bare = /^\s*\\([a-zA-Z]+)((?:#\d)*)/.exec(text.slice(from, from + 80));
  const name =
    bare?.[1] ?? (first && /^\\([a-zA-Z]+)$/.exec(contents(first))?.[1]);
  let index = bare ? from + bare[0].length : first ? first.end + 1 : from;
  const counted = /^\s*\[(\d)\](?:\s*\[([^[\]]*)\])?/.exec(
    text.slice(index, index + 200),
  );
  if (counted) index += counted[0].length;
  const value = group(index);
  if (!name || !value) return null;
  const count = Number(counted?.[1] ?? (bare?.[2]?.length ?? 0) / 2);
  if (count > 0) {
    ctx.commands.set(name, {
      arguments: count,
      fallback: counted?.[2] ?? null,
      body: contents(value),
    });
    return value.end + 1;
  }
  let body = replaceMacros(contents(value), ctx.macros);
  if (command.startsWith("pgfmath")) {
    const result = evaluateTikzNumber(body);
    if (result !== null)
      body = String(
        command === "pgfmathtruncatemacro"
          ? Math.trunc(result)
          : Number(result.toFixed(5)),
      );
  }
  ctx.macros.set(name, body);
  return value.end + 1;
}

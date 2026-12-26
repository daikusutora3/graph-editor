import {
  expandCommand,
  expandForeach,
  isConditional,
  MAX_LOOP_ITEMS,
  readConditional,
  readForeach,
} from "../tikz-loops";
import {
  commandEnd,
  findClosing,
  skipTrivia,
  type SourceRange,
} from "../tikz-source";
import type { Source, Scope } from "./types";
import type { ParseContext } from "./context";
import { PATH_COMMANDS, nextStatement, findCommand } from "./syntax";
import { readDefinition, startsDefinition } from "./definitions";
import { readPath } from "./path";

/** Beamer's way of showing something on some slides only. */
const OVERLAYS = /^(?:only|onslide|uncover|visible|invisible)$/;
const OVERLAY_SPEC = /^\s*<[^<>;{}[\]]*>/;

const MAX_EXPANDED_CHARS = 2_000_000;
const MAX_NESTING = 40;

/** Reads statements up to a closing `\end` or brace and returns its index. */
export function readBody(
  ctx: ParseContext,
  source: Source,
  from: number,
  end: number,
  scope: Scope,
  depth: number,
): number {
  const { text } = source;
  let index = from;
  let unknown: SourceRange | null = null;
  while (true) {
    const before = unknown;
    unknown = null;
    index = skipTrivia(text, index, end);
    if (index >= end) return end;
    const character = text[index]!;
    if (character === ";") {
      index += 1;
      continue;
    }
    if (character === "}") {
      if (depth === 0) {
        ctx.diagnostics.failUnexpected(source, index, end);
        index += 1;
        continue;
      }
      return index;
    }
    if (character === "{") {
      const close = findClosing(text, index + 1, "}", end);
      if (close < 0) {
        ctx.diagnostics.failAt(
          source,
          "unclosed",
          { start: index, end: index + 1 },
          "{",
        );
        return end;
      }
      readNested(ctx, source, index + 1, close, scope, depth);
      index = close + 1;
      continue;
    }
    if (character !== "\\") {
      // A path that starts here means that its command is misspelled.
      if (before && character === "(")
        ctx.diagnostics.failUnexpected(source, before.start, before.end);
      else ctx.diagnostics.failUnexpected(source, index, end);
      index = nextStatement(source, index + 1, end);
      continue;
    }

    const wordStop = commandEnd(text, index);
    const command = text.slice(index + 1, wordStop);
    const overlay =
      PATH_COMMANDS.has(command) || OVERLAYS.test(command)
        ? OVERLAY_SPEC.exec(text.slice(wordStop, Math.min(end, wordStop + 60)))
        : null;
    const nameEnd = wordStop + (overlay?.[0].length ?? 0);
    if (OVERLAYS.test(command)) {
      index = nameEnd;
      continue;
    }
    if (command === "end") return index;
    if (command === "begin") {
      index = readEnvironment(ctx, source, index, end, scope, depth);
      continue;
    }
    if (PATH_COMMANDS.has(command)) {
      index = readPath(ctx, source, index, nameEnd, command, end, scope);
      continue;
    }
    if (command === "foreach") {
      index = readLoop(ctx, source, index, nameEnd, end, scope, depth);
      continue;
    }
    if (startsDefinition(text, index)) {
      const next = readDefinition(ctx, source, command, nameEnd, end, scope);
      index = next ?? nextStatement(source, nameEnd, end);
      if (depth === 0 && ctx.statements.length === 0)
        ctx.definitionsEnd = index;
      continue;
    }
    if (isConditional(command)) {
      const range = { start: index, end: nameEnd };
      const next = readBranch(ctx, source, range, command, end, scope, depth);
      if (next !== null) {
        index = next;
        continue;
      }
    }
    const macro = ctx.commands.get(command);
    const call = macro && expandCommand(macro, text, nameEnd, end);
    if (call) {
      const range = { start: index, end: call.end };
      expand(ctx, source, range, command, [call.body], scope, depth);
      index = call.end;
      continue;
    }
    unknown = { start: index, end: nameEnd };
    index = readOther(ctx, source, index, nameEnd, command, end);
  }
}

/** Reads a group whose definitions end with it. */
function readNested(
  ctx: ParseContext,
  source: Source,
  start: number,
  end: number,
  scope: Scope,
  depth: number,
) {
  if (depth >= MAX_NESTING) return start;
  const outer = {
    styles: ctx.styles,
    colors: ctx.colors,
    macros: ctx.macros,
  };
  ctx.styles = new Map(outer.styles);
  ctx.colors = new Map(outer.colors);
  ctx.macros = new Map(outer.macros);
  const stop = readBody(
    ctx,
    source,
    start,
    end,
    { ...scope, options: [...scope.options] },
    depth + 1,
  );
  ctx.styles = outer.styles;
  ctx.colors = outer.colors;
  ctx.macros = outer.macros;
  return stop;
}

function readEnvironment(
  ctx: ParseContext,
  source: Source,
  start: number,
  end: number,
  scope: Scope,
  depth: number,
): number {
  const { text } = source;
  const name = /^\\begin\s*\{([^{}]*)\}/.exec(text.slice(start, start + 80));
  if (!name) {
    ctx.diagnostics.failUnexpected(source, start, end);
    return nextStatement(source, start + 6, end);
  }
  const environment = name[1]!;
  const inner: Scope = { ...scope, options: [...scope.options] };
  let index = start + name[0].length;
  if (!/^(?:scope|pgfonlayer|tikzpicture)$/.test(environment)) {
    const close = findCommand(
      text,
      new RegExp(
        `\\\\end\\s*\\{${environment.replace(/[^a-zA-Z]/g, "\\$&")}\\}`,
        "g",
      ),
      index,
    );
    addOther(ctx, source, start, close?.end ?? end, "begin");
    return close?.end ?? end;
  }
  const bracket = skipTrivia(text, index, end);
  if (environment === "pgfonlayer" && text[bracket] === "{")
    index = findClosing(text, bracket + 1, "}", end) + 1 || end;
  else if (text[bracket] === "[") {
    const close = findClosing(text, bracket + 1, "]", end);
    if (close < 0) {
      ctx.diagnostics.failAt(
        source,
        "unclosed",
        { start: bracket, end: bracket + 1 },
        "[",
      );
      return end;
    }
    ctx.applyScopeOptions(source, { start: bracket + 1, end: close }, inner);
    index = close + 1;
  }
  const stop = readNested(ctx, source, index, end, inner, depth);
  const closing = /^\\end\s*\{([^{}]*)\}/.exec(text.slice(stop, stop + 80));
  if (closing?.[1] !== environment) {
    ctx.diagnostics.failAt(
      source,
      "missing-end",
      { start, end: start + name[0].length },
      environment,
    );
    return closing ? stop + closing[0].length : end;
  }
  return stop + closing[0].length;
}

/** Any other command: kept, and reported when it draws something. */
function readOther(
  ctx: ParseContext,
  source: Source,
  start: number,
  nameEnd: number,
  command: string,
  end: number,
): number {
  const { text } = source;
  if (/^(?:matrix|graph|pic|datavisualization|calendar)$/.test(command)) {
    const semicolon = findClosing(text, nameEnd, ";", end);
    const stop = semicolon < 0 ? end : semicolon + 1;
    if (semicolon < 0) ctx.diagnostics.failAtEnd(source, start, end);
    addOther(ctx, source, start, stop, command);
    return stop;
  }
  let index = nameEnd;
  let hasArgument = false;
  while (true) {
    const next = skipTrivia(text, index, end);
    const close =
      text[next] === "{"
        ? findClosing(text, next + 1, "}", end)
        : text[next] === "["
          ? findClosing(text, next + 1, "]", end)
          : -1;
    if (close < 0) break;
    hasArgument = true;
    index = close + 1;
  }
  if (hasArgument) addOther(ctx, source, start, index, command);
  return index;
}

function addOther(
  ctx: ParseContext,
  source: Source,
  start: number,
  end: number,
  command: string,
) {
  ctx.diagnostics.noticeAt(source, "not-drawn", { start, end });
  if (source.loop === null)
    ctx.addStatement({ start, end, command, head: start, plain: false });
}

function readLoop(
  ctx: ParseContext,
  source: Source,
  start: number,
  nameEnd: number,
  end: number,
  scope: Scope,
  depth: number,
): number {
  const { text } = source;
  const loop = readForeach(text, nameEnd, end, ctx.macros);
  if (!loop || depth >= MAX_NESTING) {
    ctx.diagnostics.failAt(
      source,
      "unexpected",
      { start, end: nameEnd },
      "\\foreach",
    );
    return nextStatement(source, nameEnd, end);
  }
  if (loop.items.length > MAX_LOOP_ITEMS) {
    ctx.diagnostics.failAt(
      source,
      "too-large",
      { start, end: nameEnd },
      "\\foreach",
    );
    return loop.end;
  }
  const bodies = expandForeach(loop, text, ctx.macros);
  expand(
    ctx,
    source,
    { start, end: loop.end },
    "foreach",
    bodies,
    scope,
    depth,
  );
  return loop.end;
}

/** Reads what a loop or a macro writes out. */
function expand(
  ctx: ParseContext,
  source: Source,
  range: SourceRange,
  command: string,
  bodies: readonly string[],
  scope: Scope,
  depth: number,
) {
  const expansion = bodies.join("\n");
  ctx.expandedChars += expansion.length;
  if (ctx.expandedChars > MAX_EXPANDED_CHARS || depth >= MAX_NESTING) {
    ctx.diagnostics.failAt(source, "too-large", range, `\\${command}`);
    return;
  }
  const loop =
    source.loop ??
    ctx.addStatement({
      ...range,
      command,
      head: range.start + command.length + 1,
      plain: true,
      frame: scope.frame,
      expansion,
    });
  for (const text of bodies)
    readNested(ctx, { text, loop }, 0, text.length, scope, depth);
}

/** Reads the part of `\ifnum … \fi` that TeX would; null without a `\fi`. */
function readBranch(
  ctx: ParseContext,
  source: Source,
  { end: nameEnd, start }: SourceRange,
  command: string,
  end: number,
  scope: Scope,
  depth: number,
): number | null {
  const { text } = source;
  const found = readConditional(text, command, nameEnd, end, ctx.macros);
  if (!found) return null;
  const branch = found.isMet ? found.met : found.otherwise;
  if (found.isMet === null) addOther(ctx, source, start, found.end, command);
  else if (branch)
    readBody(ctx, source, branch.start, branch.end, scope, depth);
  return found.end;
}

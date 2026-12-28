import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_NODES,
} from "../../core/graph/graph-limits";
import { BASE_FRAME } from "./tikz-coordinates";
import { mixedArrowEdges } from "./tikz-graph";
import type { TikzNode, TikzPicture } from "./tikz-picture";
import { lineEnd, skipTrivia, type SourceRange } from "./tikz-source";
import type { Source, Scope } from "./parse/types";
import { ParseContext } from "./parse/context";
import { findCommand } from "./parse/syntax";
import { readPreamble } from "./parse/definitions";
import { readBody } from "./parse/body";

export function parseTikz(text: string): TikzPicture {
  const ctx = new ParseContext();
  const source: Source = { text, loop: null };
  const scope: Scope = {
    frame: BASE_FRAME,
    options: [],
    distance: "1cm and 1cm",
    onGrid: false,
  };
  const begin = findCommand(text, /\\begin\s*\{tikzpicture\}/g, 0);
  readPreamble(ctx, source, begin?.start ?? 0, scope);

  let index = begin?.end ?? 0;
  let options: SourceRange | null = null;
  if (begin) {
    const bracket = skipTrivia(text, index);
    if (text[bracket] === "[") {
      const close = ctx.requiredClosing(source, bracket, "]", text.length);
      if (close >= 0) {
        options = { start: bracket + 1, end: close };
        ctx.applyScopeOptions(source, options, scope);
        index = close + 1;
      }
    }
  }
  const frame = scope.frame;
  const bodyStart = index;
  const bodyEnd = readBody(ctx, source, index, text.length, scope, 0);
  const closing = /^\\end\s*\{tikzpicture\}/.exec(
    text.slice(bodyEnd, bodyEnd + 40),
  );
  if (begin && !closing && !ctx.diagnostics.hasProblems)
    ctx.diagnostics.fail("missing-end", begin.start, begin.end, "tikzpicture");
  if (!begin && bodyEnd < text.length)
    ctx.diagnostics.fail(
      "unexpected",
      bodyEnd,
      lineEnd(text, bodyEnd),
      "\\end",
    );
  const next =
    closing &&
    findCommand(
      text,
      /\\begin\s*\{tikzpicture\}/g,
      bodyEnd + closing[0].length,
    );
  if (next) ctx.diagnostics.notice("second-picture", next.start, next.end);

  return {
    text,
    ...collectElements(ctx),
    statements: ctx.statements,
    body: { start: bodyStart, end: bodyEnd },
    environment:
      begin && closing
        ? { start: begin.start, end: bodyEnd + closing[0].length }
        : null,
    definitionsEnd: ctx.definitionsEnd,
    options,
    begin: begin && {
      start: begin.start,
      end: options ? options.end + 1 : begin.end,
    },
    frame,
    styles: ctx.styles,
    colors: ctx.colors,
    names: ctx.names,
    missing: ctx.missing,
    problems: ctx.diagnostics.relevantProblems(),
    notices: ctx.diagnostics.outerNotices(),
  };
}

/** Keeps coordinates that no edge uses out of the graph. */
function collectElements(ctx: ParseContext) {
  const used = new Set(ctx.edges.flatMap((edge) => [edge.from, edge.to]));
  const indexes = new Map<number, number>();
  const nodes: TikzNode[] = [];
  ctx.nodes.forEach((node, index) => {
    if (node.isPoint && !used.has(index)) return;
    node.isShadowed =
      node.name !== "" && ctx.names.get(node.name)?.node !== index;
    indexes.set(index, nodes.length);
    nodes.push(node);
  });
  for (const edge of ctx.edges) {
    edge.from = indexes.get(edge.from)!;
    edge.to = indexes.get(edge.to)!;
  }
  for (const statement of ctx.statements)
    statement.nodes = statement.nodes.flatMap(
      (index) => indexes.get(index) ?? [],
    );
  const { edges } = ctx;
  if (nodes.length > GRAPH_MAX_NODES)
    ctx.diagnostics.fail("too-many-nodes", 0, 0, String(nodes.length));
  if (edges.length > GRAPH_MAX_EDGES)
    ctx.diagnostics.fail("too-many-edges", 0, 0, String(edges.length));
  for (const { source, statement } of mixedArrowEdges(edges)) {
    const whole = ctx.statements[statement]!;
    ctx.diagnostics.notice(
      "mixed-arrows",
      source?.from.start ?? whole.start,
      source?.to.end ?? whole.end,
    );
  }
  return { nodes, edges };
}

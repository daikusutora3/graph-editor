import type { EdgeId, NodeId } from "../../../core/graph/model";
import type { TikzDocument } from "../tikz-document";
import { parseTikz } from "../tikz-parse";
import { applyEdits, lineEnd, lineStart, type TextEdit } from "../tikz-source";
import { definitionLines } from "../tikz-write";
import type { PatchContext } from "./context";

export function finish(
  ctx: PatchContext,
  nodeIds: NodeId[],
  edgeIds: EdgeId[],
): TikzDocument | null {
  let text = applyEdits(ctx.text, ctx.edits);
  let picture = parseTikz(text);
  const definitions = definitionEdit(picture);
  if (definitions) {
    text = applyEdits(text, [definitions]);
    picture = parseTikz(text);
  }
  const cleaned = withoutUnusedColors(ctx, text);
  if (cleaned !== text) picture = parseTikz(cleaned);
  return picture.problems.length > 0 ||
    picture.nodes.length !== nodeIds.length ||
    picture.edges.length !== edgeIds.length
    ? null
    : { ...ctx.document, picture, nodeIds, edgeIds };
}

/** Drops the editor's own definitions that nothing uses after this change. */
function withoutUnusedColors(ctx: PatchContext, text: string) {
  const { nodes, edges, lostNodes, lostEdges } = ctx.differences;
  const dropped = new Set<string>();
  const drop = (elements: readonly { color?: string }[], index: number) =>
    dropped.add(elements[index]!.color ?? "paper");
  for (const [index, { color }] of nodes)
    if (color) drop(ctx.picture.nodes, index);
  for (const [index, { color }] of edges)
    if (color) drop(ctx.picture.edges, index);
  for (const index of lostNodes) drop(ctx.picture.nodes, index);
  for (const index of lostEdges) drop(ctx.picture.edges, index);
  let result = text;
  for (const color of dropped)
    for (const name of [`ge ${color}`, `ge-${color}-light`, `ge-${color}`])
      result = withoutUnusedDefinition(result, name);
  return result === text ? text : withoutUnusedDefinition(result, "ge-ink");
}

/** Removes a definition written by `definitionLines` that has become unused. */
function withoutUnusedDefinition(text: string, name: string) {
  const definition = `(?:\\\\definecolor\\{${name}\\}\\{HTML\\}\\{[0-9A-F]{6}\\}|\\\\tikzset\\{${name}/\\.style=\\{[^{}]*\\}\\})`;
  const without = text
    .replace(new RegExp(`^[ \\t]*${definition}[ \\t]*\\n`, "gm"), "")
    .replace(new RegExp(`${definition} ?`, "g"), "");
  return new RegExp(`${name}(?![a-z-])`).test(without) ? text : without;
}

/** Defines the `ge …` styles and colors that a text uses but lacks. */
export function definitionEdit(
  picture: TikzDocument["picture"],
): TextEdit | null {
  const { text, body, begin, definitionsEnd, styles, colors, missing } =
    picture;
  const lines = definitionLines(
    missing,
    (name) => styles.has(name) || colors.has(name),
  );
  if (lines.length === 0) return null;
  const at =
    definitionsEnd === null ? body.start : lineEnd(text, definitionsEnd);
  if (!begin && definitionsEnd === null)
    return { start: at, end: at, text: `${lines.join("\n")}\n` };
  const indentOf = (index: number) =>
    /^[ \t]*/.exec(text.slice(lineStart(text, index), index))![0];
  const next = picture.statements[0];
  const indent =
    definitionsEnd !== null
      ? indentOf(definitionsEnd)
      : next && lineStart(text, next.start) > body.start
        ? indentOf(next.start)
        : `${indentOf(begin!.start)}  `;
  return {
    start: at,
    end: at,
    text: lines.map((line) => `\n${indent}${line}`).join(""),
  };
}

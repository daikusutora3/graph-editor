import type { TikzStatement } from "../tikz-picture";
import {
  applyEdits,
  lineEnd,
  lineStart,
  type SourceRange,
} from "../tikz-source";
import type { PatchContext } from "./context";
import { referencePattern } from "./names";
import { replacePoint } from "./elements";
import { formatPaperPoint } from "./format";

export function removeElements(ctx: PatchContext) {
  const { lostNodes, lostEdges } = ctx.differences;
  const removed: TikzStatement[] = [];
  const kept: TikzStatement[] = [];
  for (const statement of ctx.picture.statements) {
    const isLost =
      statement.nodes.length + statement.edges.length > 0 &&
      statement.nodes.every((node) => lostNodes.has(node)) &&
      statement.edges.every((edge) => lostEdges.has(edge));
    if (isLost) removed.push(statement);
    else kept.push(statement);
  }
  for (const index of ctx.unusedPoints)
    replacePoint(ctx, index, ctx.nodesById.get(ctx.document.nodeIds[index]!)!);
  if (removed.length === 0) return;

  // Something the canvas does not show can still build on a lost node.
  const others = kept
    .map(({ expansion, start, end }) => expansion ?? ctx.text.slice(start, end))
    .join("\n");
  const gone: TikzStatement[] = [];
  for (const statement of removed) {
    const point = statement.nodes.find((index) =>
      referencePattern(ctx.picture.nodes[index]!.name).test(others),
    );
    if (point !== undefined) {
      const { name, x, y } = ctx.picture.nodes[point]!;
      const { frame } = statement;
      ctx.edits.push({
        start: statement.start,
        end: statement.end,
        text: `\\coordinate (${name}) at ${formatPaperPoint(ctx, { x, y }, { frame, offset: { x: 0, y: 0 } })};`,
      });
    } else gone.push(statement);
  }
  removeStatements(ctx, gone);
}

/** Takes statements out, along with the lines they leave empty. */
export function removeStatements(
  ctx: PatchContext,
  statements: readonly TikzStatement[],
) {
  const blocks: { range: SourceRange; parts: SourceRange[] }[] = [];
  for (const statement of statements.toSorted((a, b) => a.start - b.start)) {
    const range = {
      start: lineStart(ctx.text, statement.start),
      end: lineEnd(ctx.text, statement.end),
    };
    const last = blocks.at(-1);
    if (last && range.start <= last.range.end) {
      last.range.end = Math.max(last.range.end, range.end);
      last.parts.push(statement);
    } else blocks.push({ range, parts: [statement] });
  }
  for (const { range, parts } of blocks) removeBlock(ctx, range, parts);
}

function removeBlock(
  ctx: PatchContext,
  range: SourceRange,
  parts: readonly SourceRange[],
) {
  const { text } = ctx;
  const rest = applyEdits(
    text.slice(range.start, range.end),
    parts.map(({ start, end }) => ({
      start: start - range.start,
      end: end - range.start,
      text: "",
    })),
  );
  if (!/^\s*(?:%.*)?$/.test(rest)) {
    for (const { start, end } of parts)
      ctx.edits.push({
        start,
        end: text[end] === " " ? end + 1 : end,
        text: "",
      });
    return;
  }
  // Takes a blank line along that would be left with nothing to set apart.
  const end = Math.min(text.length, range.end + 1);
  const isApart = /(?:^|\n)[ \t]*\n$/.test(text.slice(0, range.start));
  const isLast = /^[ \t]*(?:\n|\\end\b|$)/.test(text.slice(end, end + 200));
  const start =
    isApart && isLast ? lineStart(text, range.start - 1) : range.start;
  ctx.edits.push({ start, end, text: "" });
}

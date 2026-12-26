import type { TikzEdge } from "../tikz-picture";
import {
  skipTrivia,
  trimRange,
  type SourceRange,
  type TextEdit,
  type TikzOption,
} from "../tikz-source";
import { arrowOption } from "../tikz-write";
import type { PatchContext } from "./context";
import { optionsOf, changeOptions } from "./options";

export function patchArrows(ctx: PatchContext) {
  const { directed, arrowScale } = ctx.model.settings;
  const wrong = new Set(
    [...ctx.differences.edges]
      .filter(([, { arrows }]) => arrows)
      .map(([index]) => index),
  );
  if (wrong.size === 0) return;
  const { edges, styles } = ctx.picture;
  const isShared = (uses: (edge: TikzEdge) => boolean) =>
    edges.every(
      (edge, index) =>
        !uses(edge) ||
        edge.hidesTips ||
        wrong.has(index) ||
        ctx.differences.lostEdges.has(index),
    );
  const sample = edges.find(
    ({ arrows, arrowOption: option, hidesTips }, index) =>
      option &&
      arrows.end &&
      !arrows.start &&
      !hidesTips &&
      !wrong.has(index) &&
      !option.leaf.detached,
  )?.arrowOption?.leaf;
  const forwards = sample
    ? ctx.text.slice(sample.start, sample.end)
    : styles.has("ge edge") || arrowScale !== 1
      ? arrowOption(arrowScale)
      : "->";
  const done = new Set<number>();

  // TikZ gives the loops of `edge` their arrow after all of their own keys.
  const automatic = styles.has("every loop")
    ? []
    : [...wrong].filter((index) => {
        const { loop, source, arrows, arrowOption: option } = edges[index]!;
        return loop && source?.kind === "edge" && arrows.end && !option;
      });
  if (automatic.length > 0) addPictureOption(ctx, "every loop/.style={}");
  for (const index of automatic) wrong.delete(index);
  for (const index of wrong) {
    const { arrowOption: option, arrows, source, statement } = edges[index]!;
    const isReversed = arrows.start && !arrows.end;
    const spec = directed
      ? isReversed
        ? arrowOption(arrowScale).replace(/^-(.*)$/, "$1-")
        : forwards
      : "-";
    const leaf = option?.leaf;
    if (leaf && done.has(leaf.start)) continue;
    if (
      leaf &&
      !leaf.detached &&
      isShared((edge) => edge.arrowOption?.leaf.start === leaf.start)
    ) {
      done.add(leaf.start);
      const owner = listWith(ctx, leaf);
      if (owner && !directed) changeOptions(ctx, [owner], -1, [leaf], []);
      else if (directed) ctx.edits.push({ ...leaf, text: spec });
      else ctx.edits.push(optionRemoval(ctx, leaf));
      continue;
    }
    const style = sharedStyle(ctx, index, isShared);
    if (style && directed) {
      if (done.has(style.end)) continue;
      done.add(style.end);
      ctx.edits.push({
        start: style.end,
        end: style.end,
        text: `${style.start < style.end ? "," : ""}${spec}`,
      });
      continue;
    }
    if (!source || (option === null && !directed)) continue;
    const path = ctx.picture.statements[statement]!;
    if (source.kind === "edge" && path.edges.length > 1)
      changeOptions(ctx, source.lists, source.connector.end, [], [spec]);
    else changeOptions(ctx, path.lists, path.head, [], [spec]);
  }
}

function addPictureOption(ctx: PatchContext, option: string) {
  const { options, begin } = ctx.picture;
  if (options) {
    const end = trimRange(ctx.text, options).end;
    const separator = end > options.start ? "," : "";
    ctx.edits.push({ start: end, end, text: `${separator}${option}` });
  } else if (begin)
    ctx.edits.push({
      start: begin.end,
      end: begin.end,
      text: `[${option}]`,
    });
}

/** The body of a style that all edges in question get their look from. */
function sharedStyle(
  ctx: PatchContext,
  index: number,
  isShared: (uses: (edge: TikzEdge) => boolean) => boolean,
): SourceRange | null {
  const styleKeys = (edge: TikzEdge) =>
    [
      ...optionsOf(ctx.picture.statements[edge.statement]!.lists),
      ...optionsOf(edge.source?.lists ?? []),
    ].map(({ key }) => key);
  for (const key of styleKeys(ctx.picture.edges[index]!)) {
    const style = ctx.picture.styles.get(key);
    if (
      style?.body &&
      isShared((edge) => !edge.source || styleKeys(edge).includes(key))
    )
      return style.body;
  }
  return null;
}

function listWith(ctx: PatchContext, option: TikzOption) {
  for (const { lists } of ctx.picture.statements)
    for (const list of lists) if (list.options.includes(option)) return list;
  for (const { source } of ctx.picture.edges)
    for (const list of source?.lists ?? [])
      if (list.options.includes(option)) return list;
  return null;
}

/** Removes a key from a list that is not at hand, with one of its commas. */
function optionRemoval(
  ctx: PatchContext,
  { start, end }: SourceRange,
): TextEdit {
  const next = skipTrivia(ctx.text, end);
  if (ctx.text[next] === ",")
    return { start, end: skipTrivia(ctx.text, next + 1), text: "" };
  const before = ctx.text.slice(0, start).trimEnd();
  return before.endsWith(",")
    ? { start: before.length - 1, end, text: "" }
    : { start, end, text: "" };
}

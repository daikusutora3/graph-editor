import { isGraphText } from "../../../core/graph/graph-limits";
import {
  applyFrame,
  BASE_FRAME,
  transformFrame,
  type TikzFrame,
  type TikzPoint,
} from "../tikz-coordinates";
import { replaceMacros } from "../tikz-loops";
import {
  NODE_RADIUS_CM,
  readEdgeLook,
  readNodeLook,
  type NodeLook,
} from "../tikz-looks";
import { plainSource, type SourceRange, type TikzOption } from "../tikz-source";
import { decodeTikzLabel } from "../tikz-text";
import { evaluateTikzValue } from "../tikz-values";
import type { Source, Scope, PathPoint, NodeText, EdgeDraft } from "./types";
import type { ParseContext } from "./context";
import { ownOptions } from "./syntax";
import { middle, resolvePoint } from "./points";

/** Keys that belong to one node and not to all that look like it. */
const INDIVIDUAL_KEYS =
  /^(?:name|at|label|pin|xshift|yshift|shift|node distance|initial.*|accepting.*|".*|(?:above|below|left|right).*)$/;

/** Adds a node, or returns null for text that is not a vertex. */
export function addNode(
  ctx: ParseContext,
  source: Source,
  statement: number,
  node: NodeText,
  from: PathPoint,
  scope: Scope,
  coordinate: boolean,
): number | null {
  const { text } = source;
  const look = readNodeLook(
    ownOptions(node.lists),
    ctx.lookContext(scope),
    coordinate,
  );
  const written = node.name
    ? plainSource(text.slice(node.name.start, node.name.end))
    : look.name;
  const name = replaceMacros(written, ctx.macros);
  if (!coordinate && !name && !look.visible) return null;
  if (look.fit !== null) {
    if (name) addFrame(ctx, name, look.fit, statement);
    return null;
  }

  let center: TikzPoint | null = { x: from.x, y: from.y };
  const position = node.position
    ? plainSource(text.slice(node.position.start + 1, node.position.end - 1))
    : look.at;
  if (position !== null) {
    center = resolvePoint(
      ctx,
      source,
      position,
      node.position ?? node.range,
      scope,
    );
  } else if (look.placement) {
    center = placeBeside(ctx, source, look.placement, node.range, scope);
  }
  if (!center) center = { x: from.x, y: from.y };
  // A node keeps its size and its direction inside a scaled or turned scope.
  let own: TikzFrame = { ...scope.frame, matrix: BASE_FRAME.matrix };
  for (const option of look.transforms)
    own = transformFrame(own, option) ?? own;
  const offset = applyFrame(own, { x: 0, y: 0 });

  const label = node.content
    ? readLabel(ctx, source, node.content)
    : { text: "" };
  const outside = label.text === "" ? look.outsideLabel : null;
  const shown = outside ? decodeTikzLabel(outside.text) : label;
  checkLabel(ctx, source, shown, outside?.range ?? node.content ?? node.range);

  const index = ctx.nodes.length;
  ctx.nodes.push({
    isShadowed: false,
    isPoint: coordinate,
    template: coordinate
      ? null
      : ownOptions(node.lists)
          .filter(
            (option) =>
              !look.colorOptions.includes(option) &&
              option !== look.placement?.option &&
              !INDIVIDUAL_KEYS.test(option.key),
          )
          .map(({ start, end }) => text.slice(start, end)),
    name,
    label: shown.text,
    x: center.x + offset.x,
    y: center.y + offset.y,
    color: look.color,
    statement,
    source:
      source.loop === null
        ? {
            frame: scope.frame,
            offset,
            name: node.name,
            position: node.position,
            placement:
              position === null ? (look.placement?.option ?? null) : null,
            lists: node.lists,
            colorOptions: look.colorOptions,
            label: outside?.range ?? node.content,
            head: node.head,
          }
        : null,
  });
  ctx.statements[statement]!.nodes.push(index);
  if (name) ctx.names.set(name, { node: index });
  return index;
}

/** A frame around nodes is nothing to show, but edges can lead to it. */
function addFrame(
  ctx: ParseContext,
  name: string,
  fit: string,
  statement: number,
) {
  const inside = [...fit.matchAll(/\(([^()]*)\)/g)].flatMap(
    ([, inner]) => ctx.placeOf(inner!.trim()) ?? [],
  );
  ctx.names.set(name, { node: ctx.nodes.length });
  ctx.nodes.push({
    isShadowed: false,
    ...middle(inside),
    isPoint: true,
    template: null,
    name,
    label: "",
    color: undefined,
    statement,
    source: null,
  });
}

/** Resolves `right=of a`, `above left=1cm of b` and `right of=a`. */
function placeBeside(
  ctx: ParseContext,
  source: Source,
  { distance, option }: NonNullable<NodeLook["placement"]>,
  range: SourceRange,
  scope: Scope,
): TikzPoint | null {
  const older = option.key.endsWith(" of");
  const side = older ? option.key.slice(0, -3) : option.key;
  const [, spacing = "", target = ""] = older
    ? [null, "", option.value ?? ""]
    : (/^(.*?)\s*\bof\s+(.*)$/.exec(option.value ?? "") ?? []);
  const name = target.trim();
  const anchor = ctx.findNamed(name);
  if (anchor === null) {
    ctx.diagnostics.failUnknownNode(source, range, name);
    return null;
  }
  const [vertical = "", horizontal] = replaceMacros(
    spacing.trim() || (distance ?? scope.distance),
    ctx.macros,
  ).split(/\band\b/);
  const isSingle = older || horizontal === undefined;
  const length = (part: string, { x, y }: TikzPoint, isAcross: boolean) => {
    const { hasUnit, value } = evaluateTikzValue(part.trim()) ?? {
      hasUnit: true,
      value: 1,
    };
    if (!hasUnit) return { x: value * x, y: value * y };
    return isAcross ? { x: value, y: 0 } : { x: 0, y: value };
  };
  const { xVector, yVector } = scope.frame;
  const across = length(isSingle ? vertical : horizontal, xVector, true);
  const up = length(vertical, yVector, false);

  const dx = /left/.test(side) ? -1 : /right/.test(side) ? 1 : 0;
  const dy = /below/.test(side) ? -1 : /above/.test(side) ? 1 : 0;
  const slope = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
  const reach = isSingle ? slope : 1;
  const { isPoint, x, y } = ctx.nodes[anchor]!;
  // `right=of a` measures from border to border, `right of=a` between centres.
  // A bare point has no border, and `on grid` makes no difference to it.
  const borders = older ? 0 : isPoint ? 1 : scope.onGrid ? 0 : 2;
  const gap = borders * NODE_RADIUS_CM * slope;
  return {
    x: x + dx * ((across.x + up.x) * reach + gap),
    y: y + dy * ((across.y + up.y) * reach + gap),
  };
}

/** Loops write their variables into labels; elsewhere macros stay. */
function readLabel(
  ctx: ParseContext,
  { loop, text }: Source,
  { end, start }: SourceRange,
) {
  const label = text.slice(start, end);
  return decodeTikzLabel(
    loop === null ? label : replaceMacros(label, ctx.macros),
  );
}

function checkLabel(
  ctx: ParseContext,
  source: Source,
  label: { text: string; invalid?: string },
  range: SourceRange,
) {
  if (!isGraphText(label.text))
    ctx.diagnostics.failAt(source, "label-too-long", range);
  if (label.invalid)
    ctx.diagnostics.noticeAt(source, "label-code", range, label.invalid);
}

/** The last lines of a path that nothing but bare points separates. */
export function lastRun(ctx: ParseContext, drafts: readonly EdgeDraft[]) {
  const lines = drafts.filter(({ kind }) => kind !== "edge");
  let start = lines.length - 1;
  while (start > 0) {
    const { from } = lines[start]!;
    const isBare = from.node === null || ctx.nodes[from.node]!.isPoint;
    if (!isBare || lines[start - 1]!.to !== from) break;
    start -= 1;
  }
  return lines.slice(Math.max(0, start));
}

export function addEdges(
  ctx: ParseContext,
  source: Source,
  statement: number,
  command: string,
  pathOptions: readonly TikzOption[],
  drafts: readonly EdgeDraft[],
  scope: Scope,
) {
  const { text } = source;
  const context = ctx.lookContext(scope);
  const run = lastRun(ctx, drafts);
  for (const draft of drafts) {
    const range = { start: draft.from.range.start, end: draft.to.range.end };
    const look = readEdgeLook(
      {
        kind: draft.kind,
        drawn: /^(?:draw|filldraw|shadedraw)$/.test(command),
        path: pathOptions,
        own: ownOptions(draft.lists),
        from: draft.from,
        to: draft.to,
        isLoop: draft.from.node !== null && draft.from.node === draft.to.node,
        controls: draft.controls,
        frame: scope.frame,
      },
      context,
    );
    if (!look.drawn && draft.labels.length === 0) continue;
    const { node: from } = draft.from;
    const { node: to } = draft.to;
    if (from === null || to === null || !look.drawn || !look.shape) {
      ctx.diagnostics.noticeAt(source, "not-drawn", range);
      if (source.loop === null) ctx.statements[statement]!.plain = false;
      continue;
    }
    if (!look.exact) ctx.diagnostics.noticeAt(source, "curve", range);

    for (const { lists } of draft.labels)
      for (const { key } of ownOptions(lists))
        if (key.startsWith("ge ") && !ctx.styles.has(key)) ctx.missing.add(key);
    const labels = draft.labels.map((node) => ({
      node,
      decoded: readLabel(ctx, source, node.content!),
    }));
    const written = labels.find(({ decoded }) => decoded.text !== "");
    const quoted = written ? null : look.quotedLabel;
    const label =
      written?.decoded ??
      (quoted ? decodeTikzLabel(quoted.text) : { text: "" });
    const main = written ?? labels[0];
    for (const extra of labels)
      if (extra !== main && extra.decoded.text !== "")
        ctx.diagnostics.noticeAt(source, "extra-label", extra.node.range);
    checkLabel(
      ctx,
      source,
      label,
      written?.node.content ?? quoted?.range ?? range,
    );

    const index = ctx.edges.length;
    ctx.edges.push({
      from,
      to,
      label: label.text,
      color: look.color,
      arrows: look.arrows,
      // TeX puts the tips of a path at the ends of its last unbroken line.
      hidesTips:
        draft.kind !== "edge" &&
        (look.arrows.start || look.arrows.end) &&
        !(look.arrows.start && draft === run[0]) &&
        !(look.arrows.end && draft === run.at(-1)),
      arrowOption: look.arrowOption,
      bend: look.shape.bend,
      loop: look.shape.loop,
      template: look.shape.loop
        ? null
        : [
            command === "node" ? "path" : command,
            draft.kind === "edge" ? "edge" : "line",
            ...pathOptions
              .filter((option) => !look.colorOptions.includes(option))
              .map(({ start, end }) => text.slice(start, end)),
          ],
      statement,
      source:
        source.loop === null
          ? {
              kind: draft.kind,
              from: draft.from.range,
              to: draft.to.range,
              connector: draft.range,
              lists: draft.lists,
              labels: draft.labels.map((node) => node.range),
              label: main
                ? { node: main.node.range, content: main.node.content! }
                : quoted
                  ? { node: quoted.option, content: quoted.range }
                  : null,
              colorOptions: look.colorOptions,
              bendOptions: look.bendOptions,
            }
          : null,
    });
    ctx.statements[statement]!.edges.push(index);
    for (const node of draft.labels)
      nameLabel(ctx, source, statement, node, draft);
  }
}

/** A named label can be the end of another path. */
function nameLabel(
  ctx: ParseContext,
  source: Source,
  statement: number,
  node: NodeText,
  draft: EdgeDraft,
) {
  if (!node.name) return;
  const name = plainSource(source.text.slice(node.name.start, node.name.end));
  ctx.names.set(name, { node: ctx.nodes.length });
  ctx.statements[statement]!.nodes.push(ctx.nodes.length);
  ctx.nodes.push({
    isShadowed: false,
    isPoint: true,
    template: null,
    name,
    label: "",
    x: (draft.from.x + draft.to.x) / 2,
    y: (draft.from.y + draft.to.y) / 2,
    color: undefined,
    statement,
    source: null,
  });
}

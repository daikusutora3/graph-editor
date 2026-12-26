import type { GraphEdge, GraphNode } from "../../../core/graph/model";
import type { TikzFrame } from "../tikz-coordinates";
import type { EdgeDifference, NodeDifference } from "../tikz-document";
import {
  shownEdgeColor,
  shownEdgeLabel,
  shownNodeColor,
  shownNodeLabel,
  toPaperPoint,
} from "../tikz-graph";
import type { TikzEdge, TikzEdgeSource, TikzNodeSource } from "../tikz-picture";
import type { PatchContext } from "./context";
import { optionsOf, changeColor, changeOptions } from "./options";
import { nameOf } from "./names";
import {
  needsBraces,
  labelText,
  formatPaperPoint,
  shapeOptions,
  labelNode,
  nodeStatement,
  isInOptions,
} from "./format";

export function patchNode(
  ctx: PatchContext,
  index: number,
  difference: NodeDifference,
) {
  const written = ctx.picture.nodes[index]!;
  const source = written.source;
  const node = ctx.nodesById.get(ctx.document.nodeIds[index]!)!;
  if (!source) return;
  if (written.isPoint && (difference.label || difference.color)) {
    if (!ctx.unusedPoints.has(index)) replacePoint(ctx, index, node);
    return;
  }
  if (difference.position) patchPosition(ctx, source, node);
  if (difference.label) patchNodeLabel(ctx, source, node);
  if (difference.color)
    changeColor(
      ctx,
      source.lists,
      source.head,
      source.colorOptions,
      shownNodeColor(node),
      written.color !== undefined,
      "ge paper",
      (color) => `ge ${color}`,
      true,
    );
}

/** Turns a `\coordinate` into a node, which can have a label and a color. */
export function replacePoint(
  ctx: PatchContext,
  index: number,
  node: GraphNode,
) {
  const { statement } = ctx.picture.nodes[index]!;
  const { start, end, frame } = ctx.picture.statements[statement]!;
  ctx.edits.push({
    start,
    end,
    text: nodeStatement(ctx, node, nameOf(ctx, node.id), frame),
  });
}

function patchPosition(
  ctx: PatchContext,
  source: TikzNodeSource,
  node: GraphNode,
) {
  const paper = toPaperPoint(ctx.document.view, node);
  const position = formatPaperPoint(ctx, paper, source);
  if (source.position) {
    ctx.edits.push({ ...source.position, text: position });
    return;
  }
  const at = optionsOf(source.lists).find(({ key }) => key === "at");
  if (at) {
    ctx.edits.push({
      start: at.start,
      end: at.end,
      text: `at={${position}}`,
    });
    return;
  }
  if (source.placement)
    changeOptions(ctx, source.lists, source.head, [source.placement], []);
  const end = source.name
    ? ctx.text.indexOf(")", source.name.end) + 1
    : source.lists[0]
      ? source.lists[0].range.end + 1
      : source.head;
  ctx.edits.push({ start: end, end, text: ` at ${position}` });
}

function patchNodeLabel(
  ctx: PatchContext,
  source: TikzNodeSource,
  node: GraphNode,
) {
  if (!source.label) return;
  const text = labelText(ctx, shownNodeLabel(node, ctx.model), source.label);
  ctx.edits.push({
    ...source.label,
    text:
      isInOptions(source) && needsBraces(ctx, source.label, text)
        ? `{${text}}`
        : text,
  });
}

export function patchEdge(
  ctx: PatchContext,
  index: number,
  difference: EdgeDifference,
) {
  const written = ctx.picture.edges[index]!;
  const { source } = written;
  const edge = ctx.edgesById.get(ctx.document.edgeIds[index]!)!;
  if (!source) return;
  const statement = ctx.picture.statements[written.statement]!;
  if (difference.ends) patchEnds(ctx, written, source, edge, difference);
  if (difference.shape)
    patchShape(ctx, written, source, edge, difference, statement.frame);
  if (difference.color) {
    const isOwn = source.kind === "edge" && statement.edges.length > 1;
    const lists = [...statement.lists, ...source.lists];
    changeColor(
      ctx,
      isOwn ? source.lists : lists,
      isOwn ? source.connector.end : statement.head,
      source.colorOptions,
      shownEdgeColor(edge),
      written.color !== undefined,
      "draw=ge-ink",
      (color) => `draw=ge-${color}`,
      source.kind !== "edge" && statement.command === "path",
      isOwn ? undefined : (statement.lists[0] ?? null),
    );
  }
  if (difference.label) patchEdgeLabel(ctx, source, edge);
}

function patchEnds(
  ctx: PatchContext,
  written: TikzEdge,
  source: TikzEdgeSource,
  edge: GraphEdge,
  { backwards }: EdgeDifference,
) {
  const ends = backwards
    ? [edge.target, edge.source]
    : [edge.source, edge.target];
  [source.from, source.to].forEach((range, side) => {
    const old = side === 0 ? written.from : written.to;
    const id = ends[side]!;
    const name = nameOf(ctx, id);
    if (
      ctx.document.nodeIds[old] !== id ||
      ctx.picture.nodes[old]!.name !== name
    )
      ctx.edits.push({ ...range, text: `(${name})` });
  });
}

function patchShape(
  ctx: PatchContext,
  written: TikzEdge,
  source: TikzEdgeSource,
  edge: GraphEdge,
  { backwards }: EdgeDifference,
  frame: TikzFrame,
) {
  const options = shapeOptions(ctx, edge, backwards, frame);
  const isLoop = edge.source === edge.target;
  const wasLoop = written.loop !== null;
  if (source.kind === "to" || source.kind === "edge") {
    const { bendOptions } = source;
    const old = bendOptions.filter(
      ({ key }) => !(isLoop && wasLoop && /distance|looseness/.test(key)),
    );
    const angles = options.filter((option) => /^(?:out|in)=/.test(option));
    // Only as the last key does `loop` lead back to the node by itself.
    const endsInLoop = bendOptions.at(-1)?.key.startsWith("loop");
    const added = !(isLoop && wasLoop)
      ? options
      : endsInLoop
        ? [...angles, "loop"]
        : ["loop", ...angles];
    if (
      source.kind === "to" &&
      added.length === 0 &&
      old.length === optionsOf(source.lists).length &&
      old.length > 0
    ) {
      ctx.edits.push({
        start: source.connector.start,
        end: source.lists[0]!.range.end + 1,
        text: "--",
      });
      return;
    }
    // What bends the edge can also come from a style or the picture.
    const reset =
      added.length === 0 && old.length === 0 ? ["bend left=0"] : added;
    changeOptions(ctx, source.lists, source.connector.end, old, reset);
    return;
  }
  ctx.edits.push({
    ...source.connector,
    text: options.length > 0 ? `to[${options.join(",")}]` : "--",
  });
}

function patchEdgeLabel(
  ctx: PatchContext,
  source: TikzEdgeSource,
  edge: GraphEdge,
) {
  const label = shownEdgeLabel(edge, ctx.model.settings.weighted);
  const at =
    source.lists.length > 0
      ? source.lists.at(-1)!.range.end + 1
      : source.connector.end;
  if (!source.label) {
    ctx.edits.push({ start: at, end: at, text: labelNode(ctx, label) });
    return;
  }
  const { node, content } = source.label;
  const quoted = ctx.text[node.start] === '"';
  if (label) {
    const text = labelText(ctx, label, content);
    if (!quoted || !text.includes('"')) {
      ctx.edits.push({
        ...content,
        text: quoted && needsBraces(ctx, content, text) ? `{${text}}` : text,
      });
      return;
    }
  }
  if (quoted) {
    const option = optionsOf(source.lists).find(
      ({ start }) => start === node.start,
    );
    if (option)
      changeOptions(ctx, source.lists, source.connector.end, [option], []);
    if (label)
      ctx.edits.push({ start: at, end: at, text: labelNode(ctx, label) });
    return;
  }
  const start = ctx.text[node.start - 1] === " " ? node.start - 1 : node.start;
  ctx.edits.push({ start, end: node.end, text: "" });
}

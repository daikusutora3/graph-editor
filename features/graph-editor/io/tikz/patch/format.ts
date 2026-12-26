import type { GraphEdge, GraphNode } from "../../../core/graph/model";
import {
  applyFrame,
  coordinateInFrame,
  type TikzFrame,
  type TikzPoint,
} from "../tikz-coordinates";
import {
  flipShape,
  placeEdge,
  routeShape,
  shownEdgeColor,
  shownEdgeLabel,
  shownNodeColor,
  shownNodeLabel,
  toPaperPoint,
  type EdgeEnd,
} from "../tikz-graph";
import type { TikzNodeSource } from "../tikz-picture";
import { lineStart, type SourceRange } from "../tikz-source";
import {
  decodeTikzLabel,
  encodeTikzLabel,
  hasBalancedBraces,
} from "../tikz-text";
import {
  coordinateDecimals,
  edgeShapeOptions,
  formatPosition,
} from "../tikz-write";
import type { PatchContext } from "./context";
import { optionText } from "./options";
import { nameOf } from "./names";

export function needsBraces(
  ctx: PatchContext,
  { start, end }: SourceRange,
  text: string,
) {
  return (
    /[,=:[\]"]/.test(text) &&
    !(ctx.text[start - 1] === "{" && ctx.text[end] === "}")
  );
}

/** Keeps TeX commands as they are when the old label had some, too. */
export function labelText(
  ctx: PatchContext,
  label: string,
  old: SourceRange | null,
) {
  const text = encodeTikzLabel(label);
  if (!old || !label) return text;
  const written = ctx.text.slice(old.start, old.end);
  const shown = decodeTikzLabel(written).text;
  if (
    /\\[a-zA-Z]/.test(shown) &&
    /\\[a-zA-Z]/.test(label) &&
    hasBalancedBraces(label) &&
    decodeTikzLabel(label).text === label
  )
    return label;
  // Commands around the old text, such as `\textbf{…}`, go on to hold the new.
  const before = encodeTikzLabel(shown);
  const at = before ? written.lastIndexOf(before) : -1;
  const kept = `${written.slice(0, at)}${text}${written.slice(at + before.length)}`;
  return at >= 0 && decodeTikzLabel(kept).text === label ? kept : text;
}

export function formatPaperPoint(
  ctx: PatchContext,
  paper: TikzPoint,
  { frame, offset }: Pick<TikzNodeSource, "frame" | "offset">,
) {
  const point = coordinateInFrame(frame, {
    x: paper.x - offset.x,
    y: paper.y - offset.y,
  });
  const origin = applyFrame(frame, { x: 0, y: 0 });
  const unitsCm = [frame.xVector, frame.yVector].map((vector) => {
    const unit = applyFrame(frame, vector);
    return Math.hypot(unit.x - origin.x, unit.y - origin.y);
  });
  return formatPosition(
    point ?? paper,
    coordinateDecimals(ctx.document.view.pxPerCm * Math.max(...unitsCm)),
  );
}

/** Where the text has a node, or where it will be written. */
function paperPointOf(ctx: PatchContext, node: GraphNode): TikzPoint {
  const { lostNodes, nodes } = ctx.differences;
  const index = ctx.pictureIndexes.get(node.id);
  return index === undefined ||
    lostNodes.has(index) ||
    nodes.get(index)?.position
    ? toPaperPoint(ctx.document.view, node)
    : ctx.picture.nodes[index]!;
}

export function shapeOptions(
  ctx: PatchContext,
  edge: GraphEdge,
  backwards: boolean,
  frame: TikzFrame,
) {
  const route = ctx.routes.get(edge.id);
  const shape = routeShape(edge, route);
  const [source, target] = [edge.source, edge.target].map((id) => {
    const node = ctx.nodesById.get(id)!;
    return { node, onPaper: paperPointOf(ctx, node) };
  }) as [EdgeEnd, EdgeEnd];
  return edgeShapeOptions(
    backwards ? flipShape(shape) : shape,
    route,
    backwards
      ? placeEdge(target, source, frame)
      : placeEdge(source, target, frame),
    ctx.document.view,
  );
}

export function labelNode(ctx: PatchContext, label: string) {
  return label
    ? ` ${ctx.templates.labelPrefix} {${labelText(ctx, label, null)}}`
    : "";
}

export function nodeStatement(
  ctx: PatchContext,
  node: GraphNode,
  name: string,
  frame: TikzFrame,
) {
  const color = shownNodeColor(node);
  const options = [
    ...ctx.templates.nodeTemplate,
    ...(color ? [`ge ${color}`] : []),
  ];
  const position = formatPaperPoint(
    ctx,
    toPaperPoint(ctx.document.view, node),
    { frame, offset: { x: 0, y: 0 } },
  );
  const label = labelText(ctx, shownNodeLabel(node, ctx.model), null);
  return `\\node${optionText(options)} (${name}) at ${position} {${label}};`;
}

export function edgeStatement(
  ctx: PatchContext,
  edge: GraphEdge,
  frame: TikzFrame,
) {
  const [command, kind, ...common] = ctx.templates.edgeTemplate;
  const color = shownEdgeColor(edge);
  const options = optionText([
    ...common,
    ...(color ? [`draw=ge-${color}`] : []),
  ]);
  const shape = optionText(shapeOptions(ctx, edge, false, frame));
  const connector =
    kind === "edge" ? `edge${shape}` : shape ? `to${shape}` : "--";
  const label = shownEdgeLabel(edge, ctx.model.settings.weighted);
  return `\\${command}${options} (${nameOf(ctx, edge.source)}) ${connector}${labelNode(ctx, label)} (${nameOf(ctx, edge.target)});`;
}

export function indentAt(ctx: PatchContext, index: number) {
  return /^[ \t]*/.exec(ctx.text.slice(lineStart(ctx.text, index), index))![0];
}

/** Whether the label comes from a `label=…` key instead of the node text. */
export function isInOptions({ label, lists }: TikzNodeSource) {
  return (
    label !== null &&
    lists.some(
      ({ range }) => range.start <= label.start && label.end <= range.end,
    )
  );
}

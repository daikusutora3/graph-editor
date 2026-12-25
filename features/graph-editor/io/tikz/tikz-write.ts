import type {
  EdgeId,
  GraphColor,
  GraphModel,
  NodeId,
} from "../../core/graph/model";
import { TIKZ_COLORS } from "./tikz-colors";
import { BASE_FRAME, type TikzPoint } from "./tikz-coordinates";
import { bendOptions, loopOptions, type EdgePlacement } from "./tikz-curves";
import {
  placeEdge,
  PX_PER_CM,
  routeShape,
  shownEdgeColor,
  shownEdgeLabel,
  shownNodeColor,
  shownNodeLabel,
  toPaperPoint,
  type EdgeEnd,
  type EdgeRoutes,
  type EdgeShape,
  type TikzView,
} from "./tikz-graph";
import { NODE_RADIUS_CM } from "./tikz-looks";
import { encodeTikzLabel } from "./tikz-text";
import { formatNumber } from "./tikz-values";
import { normalizeLoopStepSize } from "../../core/layout/edge-routing-loops";
import type { EdgeRoutingMeta } from "../../core/layout/edge-routing";

const MAX_SPAN_CM = 12;
/** TeX cannot calculate with coordinates in the ten thousands. */
const MAX_SPAN_UNITS = 200;
const MAX_NAME_LENGTH = 24;
const LOOP_DISTANCE_MM = 10;

export const TIKZ_PREAMBLE =
  "\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}";

export const TIKZ_STYLES = {
  "ge vertex":
    "rounded rectangle,draw=ge-ink,fill=white,minimum size=0.6cm,line width=0.6pt,inner sep=2pt,outer sep=0.3pt,font=\\small",
  "ge edge": "draw=ge-ink,line width=0.6pt",
  "ge label": "fill=white,inner sep=1.5pt,font=\\small",
} as const;

export function arrowOption(scale: number) {
  const rounded = formatNumber(scale, 2);
  return rounded === "1" ? "-{Stealth}" : `-{Stealth[scale=${rounded}]}`;
}

export function isNodeName(label: string) {
  return /^[A-Za-z0-9]+$/.test(label) && label.length <= MAX_NAME_LENGTH;
}

/**
 * Names new nodes after their labels where that works, otherwise `v0`, `v1`, …
 * Every name it gives out joins `names`.
 */
export function createNameSource(names: Set<string>) {
  let next = 0;
  return (label: string) => {
    let name = label;
    if (!isNodeName(label) || names.has(label)) {
      while (names.has(`v${next}`)) next += 1;
      name = `v${next}`;
    }
    names.add(name);
    return name;
  };
}

function nodeNames(model: GraphModel) {
  const counts = new Map<string, number>();
  for (const { label } of model.nodes)
    counts.set(label, (counts.get(label) ?? 0) + 1);
  const own = model.nodes.filter(
    ({ label }) => isNodeName(label) && counts.get(label) === 1,
  );
  const names = new Map(own.map(({ id, label }) => [id, label]));
  const nextName = createNameSource(new Set(names.values()));
  for (const { id } of model.nodes)
    if (!names.has(id)) names.set(id, nextName(""));
  return names;
}

/** Lines that define the given `ge …` styles and colors. */
export function definitionLines(
  names: ReadonlySet<string>,
  isDefined: (name: string) => boolean,
): string[] {
  const wanted = new Set<string>();
  const want = (name: string) => {
    if (wanted.has(name) || isDefined(name)) return;
    wanted.add(name);
    for (const needed of definitionNeeds(name)) want(needed);
  };
  for (const name of names) want(name);
  const lines: string[] = [];
  const add = (...definitions: (string | false | undefined)[]) => {
    const line = definitions.filter(Boolean).join(" ");
    if (line) lines.push(line);
  };
  for (const [style, body] of Object.entries(TIKZ_STYLES))
    add(wanted.has(style) && `\\tikzset{${style}/.style={${body}}}`);
  add(wanted.has("ge-ink") && colorDefinition("ge-ink"));
  for (const color of Object.keys(TIKZ_COLORS) as GraphColor[]) {
    add(
      ...["", "-light", "-stroke", "-fill"]
        .map((suffix) => `ge-${color}${suffix}`)
        .filter((name) => wanted.has(name))
        .map(colorDefinition),
    );
    add(
      wanted.has(`ge ${color}`) &&
        `\\tikzset{ge ${color}/.style={${nodeColorStyle(color)}}}`,
    );
  }
  return lines;
}

function definitionNeeds(name: string): string[] {
  if (name === "ge vertex" || name === "ge edge") return ["ge-ink"];
  const color = /^ge ([a-z]+)$/.exec(name)?.[1];
  if (!color || !Object.hasOwn(TIKZ_COLORS, color)) return [];
  if (color === "paper" || color === "white") return ["ge-ink"];
  return color === "black"
    ? ["ge-black"]
    : [`ge-${color}`, `ge-${color}-light`];
}

function nodeColorStyle(color: GraphColor) {
  if (color === "paper") return "draw=ge-ink,fill=white,text=black";
  if (color === "white") return "draw=ge-ink,fill=white";
  return color === "black"
    ? "draw=ge-black,fill=ge-black,text=white"
    : `draw=ge-${color},fill=ge-${color}-light`;
}

function colorDefinition(name: string) {
  const [, color, part] = /^ge-([a-z]+)(?:-(light|fill|stroke))?$/.exec(name)!;
  const palette =
    TIKZ_COLORS[color === "ink" ? "paper" : (color as GraphColor)];
  const value =
    part === "light" || part === "fill" ? palette.fill : palette.stroke;
  return `\\definecolor{${name}}{HTML}{${value}}`;
}

/** Digits after the point that keep a coordinate within a pixel. */
export function coordinateDecimals(pxPerUnit: number) {
  return Math.max(0, Math.ceil(Math.log10(Math.max(1, pxPerUnit) / 1.8)));
}

export function formatPosition(point: TikzPoint, decimals: number) {
  return `(${formatNumber(point.x, decimals)},${formatNumber(point.y, decimals)})`;
}

export function loopDistanceMm(
  route: EdgeRoutingMeta | undefined,
  view: TikzView,
) {
  return (
    LOOP_DISTANCE_MM *
    (normalizeLoopStepSize(route?.loopStepSizePx) / 40) *
    (PX_PER_CM / Math.max(PX_PER_CM, view.pxPerCm))
  );
}

/** The options after `to` that draw an edge the way the canvas does. */
export function edgeShapeOptions(
  { bend, loop }: EdgeShape,
  route: EdgeRoutingMeta | undefined,
  placement: EdgePlacement,
  view: TikzView,
) {
  return loop
    ? loopOptions(loop, placement.frame, loopDistanceMm(route, view))
    : bendOptions(bend!, placement, NODE_RADIUS_CM * view.pxPerCm);
}

/** Puts the lower left corner of the drawing at the origin. */
export function createTikzView(model: GraphModel, routes: EdgeRoutes) {
  const xs = model.nodes.map((node) => node.x);
  const ys = model.nodes.map((node) => node.y);
  let [minX, maxX, minY, maxY] = [xs, ys].flatMap((values) =>
    values.length
      ? [
          values.reduce((a, b) => Math.min(a, b)),
          values.reduce((a, b) => Math.max(a, b)),
        ]
      : [0, 0],
  ) as [number, number, number, number];
  const origin = { x: minX, y: maxY };
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
  for (const edge of model.edges) {
    if (edge.source !== edge.target) continue;
    const node = nodesById.get(edge.source);
    if (!node) continue;
    const radius =
      2 * normalizeLoopStepSize(routes.get(edge.id)?.loopStepSizePx);
    minX = Math.min(minX, node.x - radius);
    maxX = Math.max(maxX, node.x + radius);
    minY = Math.min(minY, node.y - radius);
    maxY = Math.max(maxY, node.y + radius);
  }
  const spanPx = Math.max(maxX - minX, maxY - minY);
  const spanUnits = spanPx / PX_PER_CM;
  const pxPerUnit =
    spanUnits > MAX_SPAN_UNITS ? spanPx / MAX_SPAN_CM : PX_PER_CM;
  const unitCm = Number(
    Math.min(1, MAX_SPAN_CM / (spanPx / pxPerUnit || 1)).toFixed(3),
  );
  return {
    view: { pxPerCm: pxPerUnit / unitCm, ...origin } satisfies TikzView,
    unitCm,
  };
}

export type WrittenTikz = {
  text: string;
  view: TikzView;
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
};

const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;

/** Writes a graph as a TikZ picture that reads well and can be edited. */
export function* createTikzTask(
  model: GraphModel,
  routes: EdgeRoutes,
): Generator<void, WrittenTikz> {
  const { settings } = model;
  const { view, unitCm } = createTikzView(model, routes);
  const names = nodeNames(model);
  const ends = new Map<NodeId, EdgeEnd>();
  const decimals = coordinateDecimals(view.pxPerCm * unitCm);
  const used = new Set<string>(["ge-ink"]);
  let japanese = false;

  const nodes: string[] = [];
  for (const node of model.nodes) {
    yield;
    const color = shownNodeColor(node);
    if (color) used.add(`ge ${color}`);
    const label = shownNodeLabel(node, model);
    japanese ||= JAPANESE.test(label);
    const paper = toPaperPoint(view, node);
    const x = formatNumber(paper.x / unitCm, decimals);
    const y = formatNumber(paper.y / unitCm, decimals);
    ends.set(node.id, { node, onPaper: { x: Number(x), y: Number(y) } });
    nodes.push(
      `  \\node[ge vertex${color ? `,ge ${color}` : ""}] (${names.get(node.id)}) at (${x},${y}) {${encodeTikzLabel(label)}};`,
    );
  }

  const edges: string[] = [];
  const edgeIds: EdgeId[] = [];
  for (const edge of model.edges) {
    yield;
    const source = ends.get(edge.source);
    const target = ends.get(edge.target);
    if (!source || !target) continue;
    const color = shownEdgeColor(edge);
    if (color) used.add(`ge-${color}`);
    const route = routes.get(edge.id);
    const options = edgeShapeOptions(
      routeShape(edge, route),
      route,
      placeEdge(source, target, BASE_FRAME),
      view,
    );
    const label = shownEdgeLabel(edge, settings.weighted);
    japanese ||= JAPANESE.test(label);
    const connector = options.length ? `to[${options.join(",")}]` : "--";
    edges.push(
      `  \\draw[ge edge${color ? `,draw=ge-${color}` : ""}] (${names.get(edge.source)}) ${connector}${label ? ` node[ge label] {${encodeTikzLabel(label)}}` : ""} (${names.get(edge.target)});`,
    );
    edgeIds.push(edge.id);
  }

  const unit = `${formatNumber(unitCm, 3)}cm`;
  const arrow = settings.directed ? `,${arrowOption(settings.arrowScale)}` : "";
  const text = [
    "% Add to your document preamble:",
    ...TIKZ_PREAMBLE.split("\n").map((line) => `% ${line}`),
    ...(japanese
      ? ["% Japanese labels need LuaLaTeX with \\usepackage{luatexja}."]
      : []),
    `\\begin{tikzpicture}[x=${unit},y=${unit},`,
    `  ge vertex/.style={${TIKZ_STYLES["ge vertex"]}},`,
    `  ge edge/.style={${TIKZ_STYLES["ge edge"]}${arrow}},`,
    `  ge label/.style={${TIKZ_STYLES["ge label"]}}]`,
    ...definitionLines(used, () => false).map((line) => `  ${line}`),
    ...(nodes.length ? ["", ...nodes] : []),
    ...(edges.length ? ["", ...edges] : []),
    "\\end{tikzpicture}",
    "",
  ].join("\n");
  return { text, view, nodeIds: model.nodes.map(({ id }) => id), edgeIds };
}

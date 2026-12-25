import { nanoid } from "nanoid";

import { edgePairKey } from "../../core/graph/edge-constraints";
import { createEdge, createNode } from "../../core/graph/graph-factory";
import { stripUndefinedProperties } from "../../core/graph/graph-utils";
import type {
  EdgeId,
  EdgeRoutingOverride,
  GraphEdge,
  GraphModel,
  GraphNode,
  GraphSettings,
  NodeId,
} from "../../core/graph/model";
import type { TikzDocument } from "./tikz-document";
import {
  chooseTikzView,
  edgeEnds,
  flipShape,
  readArrowScale,
  readDirection,
  routeShape,
  sameShape,
  tikzEdgeShape,
  toCanvasPoint,
  type EdgeRoutes,
  type EdgeShape,
  type TikzView,
} from "./tikz-graph";
import { parseTikz } from "./tikz-parse";
import { definitionEdit } from "./tikz-patch";
import type { TikzEdge, TikzNode, TikzPicture } from "./tikz-picture";
import { applyEdits } from "./tikz-source";
import { normalizeLabel } from "./tikz-text";

export type TikzMerge = {
  model: GraphModel;
  document: TikzDocument;
  /** How the text draws each edge, seen from its source in the graph. */
  shapes: Map<EdgeId, EdgeShape>;
  /** Another picture took the place of the old one. */
  isNew: boolean;
};

/** Reads a text into a graph of its own. Of the model only settings stay. */
export function openTikzText(text: string, model: GraphModel) {
  const picture = parseTikz("");
  return mergeTikzText(
    {
      picture,
      view: chooseTikzView(picture),
      nodeIds: [],
      edgeIds: [],
      generated: false,
    },
    text,
    { ...model, nodes: [], edges: [] },
  );
}

/** Reads an edited text into the graph its previous version stood for. */
export function mergeTikzText(
  document: TikzDocument,
  text: string,
  model: GraphModel,
  createId: () => string = nanoid,
): { picture: TikzPicture; merge: TikzMerge | null } {
  let picture = parseTikz(text);
  if (picture.problems.length > 0) return { picture, merge: null };
  const definitions = definitionEdit(picture);
  if (definitions) picture = parseTikz(applyEdits(text, [definitions]));

  const isNew = isNewPicture(document.picture, picture);
  const base: TikzDocument = isNew
    ? { ...document, view: chooseTikzView(picture), nodeIds: [], edgeIds: [] }
    : document;
  const nodes = mergeNodes(base, picture, model, createId);
  const settings = mergeSettings(isNew ? null : base.picture, picture, model);
  const edges = mergeEdges(base, picture, model, nodes, settings, createId);
  return {
    picture,
    merge: {
      model: {
        ...model,
        nodes: inTextOrder(model.nodes, nodes, base.nodeIds),
        edges: inTextOrder(model.edges, edges.edges, base.edgeIds),
        settings,
      },
      document: {
        picture,
        view: base.view,
        nodeIds: nodes.map(({ id }) => id),
        edgeIds: edges.edges.map(({ id }) => id),
        generated: false,
      },
      shapes: edges.shapes,
      isNew,
    },
  };
}

/**
 * Fixes the edges that the canvas would route differently from the text. The
 * same model comes back once there are none.
 */
export function pinEdgeShapes(
  model: GraphModel,
  shapes: ReadonlyMap<EdgeId, EdgeShape>,
  routes: EdgeRoutes,
): GraphModel {
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
  let isChanged = false;
  const edges = model.edges.map((edge) => {
    const shape = shapes.get(edge.id);
    const source = nodesById.get(edge.source)!;
    const target = nodesById.get(edge.target)!;
    const chord = Math.hypot(target.x - source.x, target.y - source.y);
    if (
      !shape ||
      sameShape(shape, routeShape(edge, routes.get(edge.id)), chord)
    )
      return edge;
    isChanged = true;
    return { ...edge, routing: routingFor(shape) };
  });
  return isChanged ? { ...model, edges } : model;
}

function routingFor({ bend, loop }: EdgeShape): EdgeRoutingOverride {
  if (loop)
    return {
      loopDirectionDeg: round(loop.directionDeg),
      loopSweepDeg: round(loop.sweepDeg),
    };
  const { bowPx, weight } = bend!;
  return weight === 0.5 ? { bowPx } : { bowPx, bowT: weight };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Whether a pasted picture replaced the old one instead of changing it. */
function isNewPicture(old: TikzPicture, next: TikzPicture) {
  if (old.nodes.length === 0) return next.nodes.length > 0;
  const [start, end] = changedRange(old.text, next.text);
  const isUntouched = old.nodes.some(({ statement }) => {
    const { start: from, end: to } = old.statements[statement]!;
    return from < start || to > end;
  });
  if (isUntouched) return false;
  const known = new Set(old.nodes.map(nodeKey));
  const same = next.nodes.filter((node) => known.has(nodeKey(node))).length;
  return same * 2 < old.nodes.length;
}

/** The part of the old text that an edit replaced. */
export function changedRange(old: string, next: string): [number, number] {
  const limit = Math.min(old.length, next.length);
  let start = 0;
  while (start < limit && old[start] === next[start]) start += 1;
  let kept = 0;
  while (
    kept < limit - start &&
    old[old.length - 1 - kept] === next[next.length - 1 - kept]
  )
    kept += 1;
  return [start, old.length - kept];
}

const positionKey = ({ x, y }: TikzNode) => `${x.toFixed(3)},${y.toFixed(3)}`;
const nodeKey = (node: TikzNode) =>
  JSON.stringify([node.name, node.label, positionKey(node)]);

/** For each item, the index of the old one it continues, or -1. */
function matchItems<T>(
  old: readonly T[],
  next: readonly T[],
  keys: readonly ((item: T) => string | null)[],
) {
  const matches = next.map(() => -1);
  const free = new Set(old.keys());
  for (const keyOf of keys) {
    const byKey = new Map<string, number[]>();
    for (const index of free) {
      const key = keyOf(old[index]!);
      if (key === null) continue;
      const known = byKey.get(key);
      if (known) known.push(index);
      else byKey.set(key, [index]);
    }
    for (const queue of byKey.values()) queue.reverse();
    next.forEach((item, index) => {
      if (matches[index] !== -1) return;
      const key = keyOf(item);
      const found = key === null ? undefined : byKey.get(key)?.pop();
      if (found === undefined) return;
      matches[index] = found;
      free.delete(found);
    });
  }
  return matches;
}

function mergeNodes(
  { picture: old, nodeIds, view }: TikzDocument,
  picture: TikzPicture,
  model: GraphModel,
  createId: () => string,
): GraphNode[] {
  const matches =
    nodeIds.length === 0
      ? picture.nodes.map(() => -1)
      : matchItems(old.nodes, picture.nodes, [
          nodeKey,
          ({ name }) => name || null,
          (node) => JSON.stringify([node.label, positionKey(node)]),
          positionKey,
          ({ label }) => label || null,
        ]);
  const nodesById = new Map(model.nodes.map((node) => [node.id, node]));
  const orders = new Set(
    matches.flatMap((match) => nodesById.get(nodeIds[match]!)?.order ?? []),
  );
  // A label in the text shows all labels, so nodes without one lose theirs.
  const isRevealing =
    !model.settings.showNodeLabels &&
    picture.nodes.some(({ label }) => label !== "");
  let order = 0;
  const nextOrder = () => {
    while (orders.has(order)) order += 1;
    orders.add(order);
    return order;
  };
  return picture.nodes.map((written, index) => {
    const before = old.nodes[matches[index]!];
    const node = nodesById.get(nodeIds[matches[index]!]!);
    if (!before || !node)
      return createNode({
        id: createId(),
        label: written.label,
        order: nextOrder(),
        color: written.color,
        ...canvasPosition(view, written),
      });
    const isMoved =
      Math.hypot(written.x - before.x, written.y - before.y) * view.pxPerCm >
      0.01;
    const isRelabelled =
      normalizeLabel(written.label) !==
      normalizeLabel(isRevealing ? node.label : before.label);
    const isRecolored = written.color !== before.color;
    if (!isMoved && !isRelabelled && !isRecolored) return node;
    return stripUndefinedProperties({
      ...node,
      ...(isMoved ? canvasPosition(view, written) : {}),
      ...(isRelabelled ? { label: written.label } : {}),
      ...(isRecolored ? { color: written.color } : {}),
    });
  });
}

function canvasPosition(view: TikzView, written: TikzNode) {
  const { x, y } = toCanvasPoint(view, written);
  return { x: round(x) || 0, y: round(y) || 0 };
}

function mergeSettings(
  old: TikzPicture | null,
  picture: TikzPicture,
  model: GraphModel,
): GraphSettings {
  const settings = { ...model.settings };
  const { edges, nodes } = picture;
  const direction = readDirection(edges);
  const isTurned = direction !== (old && readDirection(old.edges));
  if (direction !== null && isTurned) settings.directed = direction;
  const scale = readArrowScale(edges);
  const isRescaled = scale !== (old && readArrowScale(old.edges));
  // An undirected graph keeps a scale that its text does not show.
  if (scale !== null && (isRescaled || (isTurned && direction)))
    settings.arrowScale = round(scale);
  if (!old || nodes.some(({ label }) => label !== ""))
    settings.showNodeLabels = true;
  if (!old) {
    settings.weighted =
      edges.length > 0 &&
      edges.every(({ label }) => /^-?\d+(?:\.\d+)?$/.test(label));
    if (settings.weighted) settings.weightKind = "number";
  }
  if (edges.some(({ loop }) => loop)) settings.allowSelfLoops = true;
  const pairs = new Set(
    edges.map((edge) => {
      const [source, target] = edgeEnds(edge);
      return edgePairKey(String(source), String(target), settings.directed);
    }),
  );
  if (pairs.size < edges.length) settings.allowMultiEdges = true;
  return settings;
}

type EdgeText = { edge: TikzEdge; from: NodeId; to: NodeId };

const edgeLook = ({ edge }: EdgeText) => [
  edge.label,
  edge.color ?? null,
  edge.arrows,
  edge.bend,
  edge.loop,
];

function mergeEdges(
  { picture: old, nodeIds, edgeIds, view }: TikzDocument,
  picture: TikzPicture,
  model: GraphModel,
  nodes: readonly GraphNode[],
  settings: GraphSettings,
  createId: () => string,
) {
  const written = picture.edges.map((edge): EdgeText => ({
    edge,
    from: nodes[edge.from]!.id,
    to: nodes[edge.to]!.id,
  }));
  const before = edgeIds.length
    ? old.edges.map((edge): EdgeText => ({
        edge,
        from: nodeIds[edge.from]!,
        to: nodeIds[edge.to]!,
      }))
    : [];
  const matches = matchItems(before, written, [
    (item) => JSON.stringify([item.from, item.to, ...edgeLook(item)]),
    ({ from, to }) => JSON.stringify([from, to]),
    ({ from, to }) => edgePairKey(from, to, false),
  ]);
  const edgesById = new Map(model.edges.map((edge) => [edge.id, edge]));
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const shapes = new Map<EdgeId, EdgeShape>();
  const edges = written.map(({ edge, from, to }, index): GraphEdge => {
    const [source, target] =
      edgeEnds(edge)[0] === edge.from ? [from, to] : [to, from];
    const start = nodesById.get(source)!;
    const end = nodesById.get(target)!;
    const shape = tikzEdgeShape(
      picture,
      edge,
      view,
      Math.hypot(end.x - start.x, end.y - start.y),
    );
    const match = before[matches[index]!];
    const current = edgesById.get(edgeIds[matches[index]!]!);
    if (!match || !current) {
      const id = createId();
      shapes.set(id, shape);
      return withLabel(
        createEdge({
          id,
          source,
          target,
          weight: settings.weighted ? "1" : undefined,
          color: edge.color,
        }),
        edge.label,
        settings.weighted,
      );
    }

    const [oldSource, oldTarget] =
      edgeEnds(match.edge)[0] === match.edge.from
        ? [match.from, match.to]
        : [match.to, match.from];
    let next = current;
    // Which way an edge runs is up to the text once it shows arrows.
    const isTurned =
      settings.directed &&
      (current.source !== source || current.target !== target);
    if (isTurned || source !== oldSource || target !== oldTarget)
      next = { ...next, source, target };
    shapes.set(next.id, next.source === source ? shape : flipShape(shape));
    if (
      next !== current ||
      JSON.stringify([edge.bend, edge.loop]) !==
        JSON.stringify([match.edge.bend, match.edge.loop])
    )
      next = stripUndefinedProperties({ ...next, routing: undefined });
    if (edge.color !== match.edge.color)
      next = stripUndefinedProperties({ ...next, color: edge.color });
    if (normalizeLabel(edge.label) !== normalizeLabel(match.edge.label))
      next = withLabel(next, edge.label, settings.weighted);
    return next;
  });
  return { edges, shapes };
}

/** Puts a text on an edge: its weight where the graph shows weights. */
function withLabel(edge: GraphEdge, label: string, weighted: boolean) {
  if (!weighted || (edge.label && label))
    return stripUndefinedProperties({ ...edge, label: label || undefined });
  return label
    ? stripUndefinedProperties({ ...edge, weight: label, label: undefined })
    : { ...edge, label: "" };
}

/**
 * Keeps the graph's own order and puts new items after the one they follow in
 * the text, unless the text itself was reordered.
 */
function inTextOrder<T extends { id: string }>(
  current: readonly T[],
  written: readonly T[],
  previousIds: readonly string[],
): T[] {
  const byId = new Map(written.map((item) => [item.id, item]));
  const known = new Set(previousIds);
  const before = previousIds.filter((id) => byId.has(id));
  const after = written.filter(({ id }) => known.has(id));
  if (before.some((id, index) => after[index]!.id !== id)) return [...written];
  const followers = new Map<string | null, T[]>();
  let last: string | null = null;
  for (const item of written) {
    if (known.has(item.id)) last = item.id;
    else {
      const group = followers.get(last);
      if (group) group.push(item);
      else followers.set(last, [item]);
    }
  }
  return [
    ...(followers.get(null) ?? []),
    ...current.flatMap(({ id }) => {
      const item = byId.get(id);
      return item ? [item, ...(followers.get(id) ?? [])] : [];
    }),
  ];
}

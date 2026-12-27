import { sameSerializableValue } from "./graph-utils";
import { serializeGraphModel } from "./graph-json";
import type { ElementPatch, GraphModel, GraphPatch } from "./model";

export function prepareGraphPatch(model: GraphModel, patch: GraphPatch) {
  const next: GraphModel = {
    ...model,
    nodes: patch.nodes ? patchElements(model.nodes, patch.nodes) : model.nodes,
    edges: patch.edges ? patchElements(model.edges, patch.edges) : model.edges,
    settings: patch.settings ?? model.settings,
  };

  return { after: next, serialized: serializeGraphModel(next) };
}

function patchElements<T extends { id: string }>(
  items: T[],
  { remove, put, order }: ElementPatch<T>,
) {
  const removed = remove && new Set(remove);
  const puts = new Map<string, T>();
  for (const item of put ?? []) puts.set(item.id, item);
  const result: T[] = [];
  for (const item of items) {
    const replacement = puts.get(item.id);
    if (replacement) puts.delete(item.id);
    if (!removed?.has(item.id)) result.push(replacement ?? item);
  }
  for (const inserted of puts.values()) result.push(inserted);
  return reorderById(result, order);
}

export function diffGraphModels(
  before: GraphModel,
  after: GraphModel,
): GraphPatch {
  return createGraphPatches(before, after).forward;
}

export function createGraphPatches(before: GraphModel, after: GraphModel) {
  const forward: GraphPatch = {};
  const backward: GraphPatch = {};
  const nodes = diffElements(before.nodes, after.nodes);
  const edges = diffElements(before.edges, after.edges);
  if (nodes) {
    forward.nodes = nodes.forward;
    backward.nodes = nodes.backward;
  }
  if (edges) {
    forward.edges = edges.forward;
    backward.edges = edges.backward;
  }

  if (!sameSerializableValue(before.settings, after.settings)) {
    forward.settings = after.settings;
    backward.settings = before.settings;
  }

  return { forward, backward };
}

function diffElements<T extends { id: string }>(before: T[], after: T[]) {
  if (before === after) return undefined;
  const put: T[] = [];
  // Moves, bends and style edits keep the ID order. Compare once for both
  // directions without allocating an index for every node and edge.
  if (sameIdOrder(before, after)) {
    const restore: T[] = [];
    for (let i = 0; i < after.length; i++) {
      if (sameSerializableValue(before[i], after[i])) continue;
      put.push(after[i]!);
      restore.push(before[i]!);
    }
    return put.length
      ? { forward: { put }, backward: { put: restore } }
      : undefined;
  }

  // Keep changed and removed items in their original order for undo.
  const restore = new Map<string, T>();
  for (const item of before) restore.set(item.id, item);
  const removed = new Set(restore.keys());
  const inserted: string[] = [];
  for (const item of after) {
    const previous = restore.get(item.id);
    if (!previous) inserted.push(item.id);
    else removed.delete(item.id);
    if (previous && sameSerializableValue(previous, item))
      restore.delete(item.id);
    else put.push(item);
  }
  return {
    forward: {
      ...(removed.size > 0 ? { remove: [...removed] } : {}),
      ...(put.length > 0 ? { put } : {}),
      order: after.map((item) => item.id),
    },
    backward: {
      ...(inserted.length > 0 ? { remove: inserted } : {}),
      ...(restore.size > 0 ? { put: [...restore.values()] } : {}),
      order: before.map((item) => item.id),
    },
  };
}

function reorderById<T extends { id: string }>(items: T[], order?: string[]) {
  if (!order) {
    return items;
  }

  const byId = new Map<string, T>();
  for (const item of items) byId.set(item.id, item);
  const ordered: T[] = [];
  for (const id of order) {
    const item = byId.get(id);
    if (item) ordered.push(item);
  }
  return ordered;
}

function sameIdOrder<T extends { id: string }>(a: T[], b: T[]) {
  return (
    a.length === b.length && a.every((item, index) => item.id === b[index]?.id)
  );
}

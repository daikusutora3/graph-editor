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
  // Appending or trimming the tail needs no index of the unchanged IDs.
  const shared = Math.min(before.length, after.length);
  const put: T[] = [],
    restore: T[] = [];
  for (let i = 0; i < shared; i++) {
    const previous = before[i]!,
      next = after[i]!;
    if (previous === next) continue;
    if (previous.id !== next.id) return diffReorderedElements(before, after);
    if (sameSerializableValue(previous, next)) continue;
    put.push(next);
    restore.push(previous);
  }
  if (!put.length && before.length === after.length) return undefined;

  const forward: ElementPatch<T> = {};
  const backward: ElementPatch<T> = {};
  if (after.length > shared) {
    const added = after.slice(shared);
    put.push(...added);
    backward.remove = added.map((item) => item.id);
  } else if (before.length > shared) {
    const removed = before.slice(shared);
    restore.push(...removed);
    forward.remove = removed.map((item) => item.id);
  }
  if (put.length) forward.put = put;
  if (restore.length) backward.put = restore;
  return { forward, backward };
}

function diffReorderedElements<T extends { id: string }>(
  before: T[],
  after: T[],
) {
  // Keep changed and removed items in their original order for undo.
  const put: T[] = [];
  const restore = new Map<string, T>();
  for (const item of before) restore.set(item.id, item);
  const removed = new Set(restore.keys());
  const inserted = new Set<string>();
  for (const item of after) {
    const previous = restore.get(item.id);
    if (!previous) inserted.add(item.id);
    else removed.delete(item.id);
    if (previous && sameSerializableValue(previous, item))
      restore.delete(item.id);
    else put.push(item);
  }
  return {
    forward: elementPatch(before, after, removed, put),
    backward: elementPatch(after, before, inserted, [...restore.values()]),
  };
}

function elementPatch<T extends { id: string }>(
  before: T[],
  after: T[],
  removed: ReadonlySet<string>,
  put: T[],
) {
  const patch: ElementPatch<T> = {};
  if (removed.size) patch.remove = [...removed];
  if (put.length) patch.put = put;
  // patchElements keeps survivors in place and appends new IDs in put order.
  // Only store an order if that would produce a different sequence.
  let index = 0;
  for (const { id } of before) {
    if (removed.has(id)) continue;
    if (after[index++]?.id !== id) {
      patch.order = after.map((item) => item.id);
      break;
    }
  }
  return patch;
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

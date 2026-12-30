import type { GraphModel } from "./model";

/** Missing fields stay as they were. An explicit undefined clears a field. */
export function mergeGraphFields<T extends Record<string, unknown>>(
  element: T,
  patch: Partial<Omit<T, "id">> | undefined,
): T {
  if (!patch) return element;
  const next = { ...element, ...patch };
  for (const key of Object.keys(next)) {
    if (next[key] === undefined) delete next[key];
  }
  return next;
}

export function sameSerializableValue(a: unknown, b: unknown) {
  if (Object.is(a, b)) {
    return true;
  }

  return JSON.stringify(a) === JSON.stringify(b);
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function sameGraph(a: GraphModel, b: GraphModel) {
  return (
    a === b ||
    (sameItems(a.nodes, b.nodes) &&
      sameItems(a.edges, b.edges) &&
      sameSerializableValue(a.settings, b.settings))
  );
}

function sameItems<T>(a: readonly T[], b: readonly T[]) {
  return (
    a === b ||
    (a.length === b.length &&
      a.every((item, index) => sameSerializableValue(item, b[index])))
  );
}

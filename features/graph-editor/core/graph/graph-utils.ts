import type { GraphModel } from "./model";

export function stripUndefinedProperties<T extends Record<string, unknown>>(
  value: T,
): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;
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

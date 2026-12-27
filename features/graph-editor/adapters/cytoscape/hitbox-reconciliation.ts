import type { EdgeLabelHitbox, NodeHitbox } from "./graph-canvas-hitboxes";

export function createNodeHitboxSnapshot() {
  return createHitboxSnapshot(sameNodeHitbox);
}

export function createEdgeLabelHitboxSnapshot() {
  return createHitboxSnapshot<EdgeLabelHitbox>(
    (a, b) =>
      a.sourceLabel === b.sourceLabel &&
      a.targetLabel === b.targetLabel &&
      sameEdgeLabelGeometry(a, b),
  );
}

function createHitboxSnapshot<T extends { id: string }>(
  same: (a: T, b: T) => boolean,
) {
  let snapshot: T[] = [];
  let indexes = new Map<string, number>();
  function matches(previous: T, next: T) {
    return previous === next || same(previous, next);
  }

  function replace(replacements: T[]) {
    let next = snapshot;
    for (const replacement of replacements) {
      const index = indexes.get(replacement.id);
      if (index === undefined || matches(snapshot[index]!, replacement))
        continue;
      if (next === snapshot) next = snapshot.slice();
      next[index] = replacement;
    }
    snapshot = next;
    return snapshot;
  }

  function reset(next: T[]) {
    if (next === snapshot) return snapshot;
    if (
      next.length === snapshot.length &&
      next.every((entry, index) => entry.id === snapshot[index]!.id)
    )
      return replace(next);

    // Resolve reordered entries against the old index before publishing the new one.
    snapshot = next.map((entry) => {
      const index = indexes.get(entry.id);
      if (index === undefined) return entry;
      const previous = snapshot[index]!;
      return matches(previous, entry) ? previous : entry;
    });
    indexes = new Map(snapshot.map((entry, index) => [entry.id, index]));
    return snapshot;
  }

  return { reset, replace };
}

export function sameNodeHitbox(a: NodeHitbox, b: NodeHitbox) {
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height
  );
}

export function sameEdgeLabelGeometry(a: EdgeLabelHitbox, b: EdgeLabelHitbox) {
  return (
    a.id === b.id &&
    a.isLoop === b.isLoop &&
    a.label === b.label &&
    a.sourceX === b.sourceX &&
    a.sourceY === b.sourceY &&
    a.targetX === b.targetX &&
    a.targetY === b.targetY &&
    a.sourceWidth === b.sourceWidth &&
    a.targetWidth === b.targetWidth &&
    a.nodeHeight === b.nodeHeight &&
    a.x === b.x &&
    a.y === b.y &&
    a.bowPx === b.bowPx &&
    a.labelWidth === b.labelWidth &&
    a.labelHeight === b.labelHeight &&
    a.loopDirectionDeg === b.loopDirectionDeg &&
    a.loopSweepDeg === b.loopSweepDeg &&
    a.loopStepSizePx === b.loopStepSizePx &&
    samePoints(a.loopPoints, b.loopPoints) &&
    sameNumbers(a.controlPointDistancesPx, b.controlPointDistancesPx) &&
    sameNumbers(a.controlPointWeights, b.controlPointWeights)
  );
}

function samePoints(
  a: EdgeLabelHitbox["loopPoints"],
  b: EdgeLabelHitbox["loopPoints"],
) {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.length === b.length &&
      a.every(
        (point, index) => point.x === b[index]!.x && point.y === b[index]!.y,
      ))
  );
}

function sameNumbers(
  a: readonly number[] | undefined,
  b: readonly number[] | undefined,
) {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.length === b.length &&
      a.every((value, index) => value === b[index]))
  );
}

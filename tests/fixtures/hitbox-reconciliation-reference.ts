import type {
  EdgeLabelHitbox,
  NodeHitbox,
} from "../../features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";

import {
  sameNodeHitbox,
  sameEdgeLabelGeometry,
} from "../../features/graph-editor/adapters/cytoscape/hitbox-reconciliation";

// The previous pipeline scanned every entry. It did not compare endpoint names.
export function reconcileNodeHitboxes(
  current: NodeHitbox[],
  next: NodeHitbox[],
) {
  return reconcileHitboxes(current, next, sameNodeHitbox);
}

export function reconcileEdgeLabelHitboxes(
  current: EdgeLabelHitbox[],
  next: EdgeLabelHitbox[],
) {
  return reconcileHitboxes(current, next, sameEdgeLabelGeometry);
}

function reconcileHitboxes<T extends { id: string }>(
  current: T[],
  next: T[],
  same: (a: T, b: T) => boolean,
) {
  let changed = current.length !== next.length;
  let currentById: Map<string, T> | undefined;
  const reconciled = next.map((item, index) => {
    let previous: T | undefined = current[index];
    if (previous?.id !== item.id) {
      currentById ??= new Map(current.map((hitbox) => [hitbox.id, hitbox]));
      previous = currentById.get(item.id);
      changed = true;
    }
    if (previous && same(previous, item)) return previous;
    changed = true;
    return item;
  });
  return changed ? reconciled : current;
}

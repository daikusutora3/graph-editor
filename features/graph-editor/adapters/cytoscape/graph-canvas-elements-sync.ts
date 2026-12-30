import type {
  Core,
  CollectionReturnValue,
  ElementDefinition,
  SingularElementReturnValue,
} from "cytoscape";
import { decodeCytoscapeId } from "./cytoscape-ids";
import { projectCytoscapeElements } from "./cytoscape-coordinates";
import { parallelEdgeRepresentatives } from "./graph-canvas-geometry-refresh";

type SyncCytoscapeElementsResult = {
  changedElements: CollectionReturnValue;
  added: number;
  recreated: number;
  removed: number;
  skipped: number;
  updated: number;
};

const TRANSIENT_CLASSES = new Set([
  "edge-source",
  "label-editing",
  "range-preview",
]);

export function syncCytoscapeElements(
  cy: Core,
  elements: ElementDefinition[],
  skipNodePositionIds?: ReadonlySet<string>,
): SyncCytoscapeElementsResult {
  const projection = projectCytoscapeElements(
    cy,
    elements,
    Boolean(skipNodePositionIds?.size),
  );
  elements = projection.elements;
  const result: SyncCytoscapeElementsResult = {
    changedElements: cy.collection(),
    added: 0,
    recreated: 0,
    removed: 0,
    skipped: 0,
    updated: 0,
  };
  if (projection.rebased) result.changedElements.merge(cy.elements());
  const nextIds = new Set<string>();
  for (const { data } of elements) {
    if (typeof data?.id === "string") nextIds.add(data.id);
  }

  const current = cy.elements();
  let hasSurvivingEdges = false;
  const removed = current.filter((element) => {
    if (!nextIds.has(element.id())) return true;
    hasSurvivingEdges ||= element.isEdge();
    return false;
  });
  if (removed.length > 0) {
    const removedNodes = removed.nodes();
    if (hasSurvivingEdges) {
      const representatives = parallelEdgeRepresentatives(
        removed.edges().merge(removedNodes.connectedEdges()),
      );
      result.changedElements.merge(
        representatives.parallelEdges().not(removed),
      );
    }
    result.removed = removed.length;

    if (removed.length === current.length || removed.length === 1) {
      removed.remove();
    } else if (removedNodes.empty()) {
      // Cytoscape prepends edges in a batch. Feed them in reverse so that
      // survivors move into the same slots and retain their keyboard order.
      const batch = cy.collection();
      for (let i = removed.length - 1; i >= 0; i--) batch.merge(removed[i]!);
      batch.remove();
    } else {
      // A node also removes its incident edges at the time of removal.
      removed.forEach((element) => {
        element.remove();
      });
    }
  }

  for (const definition of elements) {
    const id = definition.data?.id;

    if (typeof id !== "string") {
      continue;
    }

    const existing = cy.getElementById(id);

    if (existing.empty()) {
      result.changedElements.merge(cy.add(definition));
      result.added += 1;
      continue;
    }

    if (shouldRecreateElement(existing, definition)) {
      result.changedElements.merge(
        (existing.group() === "edges"
          ? existing.parallelEdges()
          : existing.connectedEdges().parallelEdges()
        ).not(existing),
      );
      existing.remove();
      result.changedElements.merge(cy.add(definition));
      result.recreated += 1;
      continue;
    }

    if (!updateElement(existing, definition, skipNodePositionIds)) {
      result.skipped += 1;
      continue;
    }

    result.changedElements.merge(existing);
    result.updated += 1;
  }

  return result;
}

function shouldRecreateElement(
  element: SingularElementReturnValue,
  definition: ElementDefinition,
) {
  if (definition.group === "nodes") {
    return !element.isNode();
  }

  if (definition.group === "edges") {
    if (!element.isEdge()) {
      return true;
    }

    return (
      element.data("source") !== definition.data?.source ||
      element.data("target") !== definition.data?.target
    );
  }

  return false;
}

function updateElement(
  element: SingularElementReturnValue,
  definition: ElementDefinition,
  skipNodePositionIds?: ReadonlySet<string>,
) {
  let updated = false;
  const currentData = element.data();
  const nextData = definition.data ?? {};
  if (!sameElementData(currentData, nextData)) {
    for (const key of Object.keys(currentData)) {
      if (!(key in nextData)) element.removeData(key);
    }
    element.data(nextData);
    updated = true;
  }

  const currentClasses = element.classes();
  const nextClasses = definition.classes ?? "";
  if (currentClasses.join(" ") !== nextClasses) {
    const raw = Array.isArray(nextClasses)
      ? nextClasses.join(" ")
      : nextClasses;
    const merged = new Set(raw.match(/\S+/g));
    for (const name of currentClasses) {
      if (TRANSIENT_CLASSES.has(name)) merged.add(name);
    }
    if (
      currentClasses.length !== merged.size ||
      currentClasses.some((name) => !merged.has(name))
    ) {
      element.classes([...merged]);
      updated = true;
    }
  }

  const nextPosition = definition.position;
  if (
    nextPosition &&
    element.isNode() &&
    !skipNodePositionIds?.has(decodeCytoscapeId(element.id()))
  ) {
    const { x, y } = element.position();
    if (x !== nextPosition.x || y !== nextPosition.y) {
      element.position(nextPosition);
      updated = true;
    }
  }
  return updated;
}

function sameElementData(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  const currentKeys = Object.keys(current);
  const nextKeys = Object.keys(next);

  return (
    currentKeys.length === nextKeys.length &&
    currentKeys.every((key) => {
      const a = current[key],
        b = next[key];
      return (
        a === b ||
        (Array.isArray(a) &&
          Array.isArray(b) &&
          a.length === b.length &&
          a.every((value, index) => value === b[index]))
      );
    })
  );
}

import type { Core, EventObject } from "cytoscape";
import type { GraphModel } from "../../core/graph/model";
import { edgeDisplayLabel } from "../../core/graph/selectors";
import { decodeCytoscapeId, getCytoscapeElement } from "./cytoscape-ids";
import {
  indexHitboxModel,
  readEdgeLabelHitboxes,
  readNodeHitboxes,
  type EdgeLabelHitbox,
  type NodeHitbox,
} from "./graph-canvas-hitboxes";
import {
  createNodeHitboxSnapshot,
  createEdgeLabelHitboxSnapshot,
} from "./hitbox-reconciliation";

type HitboxIndex = ReturnType<typeof indexHitboxModel>;

export function createRenderedHitboxReader(cy: Core) {
  // Invalidate the frame to reread all geometry while retaining matching snapshot entries.
  let previousFrame:
    { index: HitboxIndex; zoom: number; x: number; y: number } | undefined;
  let nodes: NodeHitbox[] = [];
  let edges: EdgeLabelHitbox[] | null = null;
  const nodeSnapshot = createNodeHitboxSnapshot();
  const edgeSnapshot = createEdgeLabelHitboxSnapshot();
  const dirtyNodes = new Set<string>();
  const dirtyEdges = new Set<string>();

  const dirtyNode = (id: string, element = getCytoscapeElement(cy, id)) => {
    if (dirtyNodes.has(id)) return;
    dirtyNodes.add(id);
    element.connectedEdges().forEach((edge) => {
      dirtyEdges.add(decodeCytoscapeId(edge.id()));
    });
  };
  const dirtyEdge = (id: string, element = getCytoscapeElement(cy, id)) => {
    if (dirtyEdges.has(id)) return;
    dirtyEdges.add(id);
    element.parallelEdges().forEach((edge) => {
      dirtyEdges.add(decodeCytoscapeId(edge.id()));
    });
  };

  const invalidate = (event: EventObject) => {
    if (
      event.type === "add" ||
      event.type === "remove" ||
      event.target === cy
    ) {
      previousFrame = undefined;
      return;
    }
    if (!previousFrame) return;
    const element = event.target;
    if (element.isNode()) dirtyNode(decodeCytoscapeId(element.id()), element);
    else dirtyEdge(decodeCytoscapeId(element.id()), element);
  };
  const events = "position data style add remove";
  cy.on(events, invalidate);

  function markModelChanges(previous: HitboxIndex, next: HitboxIndex) {
    const { labels, edges: modelEdges } = previous;
    const { graph } = next;
    if (
      next.labels.size !== labels.size ||
      next.edges.size !== modelEdges.size ||
      graph.nodes.some((node) => !labels.has(node.id)) ||
      graph.edges.some((edge) => !modelEdges.has(edge.id))
    ) {
      previousFrame = undefined;
      return;
    }
    for (const [id, label] of next.labels)
      if (labels.get(id) !== label) dirtyNode(id);
    for (const edge of graph.edges) {
      const before = modelEdges.get(edge.id)!;
      if (
        before.source !== edge.source ||
        before.target !== edge.target ||
        edgeDisplayLabel(before, previous.graph.settings.weighted) !==
          edgeDisplayLabel(edge, graph.settings.weighted)
      )
        dirtyEdge(edge.id);
    }
  }

  return {
    read(graph: GraphModel, includeEdges: boolean) {
      const { x, y } = cy.pan();
      const zoom = cy.zoom();
      if (
        previousFrame &&
        (zoom !== previousFrame.zoom ||
          x !== previousFrame.x ||
          y !== previousFrame.y)
      )
        previousFrame = undefined;
      const index =
        previousFrame?.index.graph === graph
          ? previousFrame.index
          : indexHitboxModel(graph);
      if (previousFrame && index !== previousFrame.index)
        markModelChanges(previousFrame.index, index);

      if (!previousFrame)
        nodes = nodeSnapshot.reset(readNodeHitboxes(cy, graph, index));
      else if (dirtyNodes.size)
        nodes = nodeSnapshot.replace(
          readNodeHitboxes(cy, graph, {
            ids: dirtyNodes,
            labels: index.labels,
          }),
        );

      if (!includeEdges) edges = null;
      else if (!previousFrame || edges === null)
        edges = edgeSnapshot.reset(readEdgeLabelHitboxes(cy, graph, index));
      else if (dirtyEdges.size)
        edges = edgeSnapshot.replace(
          readEdgeLabelHitboxes(cy, graph, {
            ids: dirtyEdges,
            edges: index.edges,
            labels: index.labels,
          }),
        );

      previousFrame = { index, zoom, x, y };
      dirtyNodes.clear();
      dirtyEdges.clear();
      return { nodes, edges };
    },
    dispose() {
      cy.off(events, invalidate);
    },
  };
}

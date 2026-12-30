import {
  canUseEdgeEndpoints,
  createEdgeBatchFilter,
  filterAddableEdges,
} from "./edge-constraints";
import {
  createEdge,
  createNode,
  createNodeOrderAllocator,
  createNodeLabelAllocator,
} from "./graph-factory";
import { mergeGraphFields } from "./graph-utils";
import type {
  GraphColor,
  GraphIntent,
  GraphModel,
  GraphSettings,
} from "./model";

export function reduceGraphIntent(
  model: GraphModel,
  intent: GraphIntent,
): GraphModel {
  switch (intent.type) {
    case "replace-model":
      return intent.model;
    case "add-node": {
      const nextOrder = createNodeOrderAllocator(model.nodes);
      const nextLabel = createNodeLabelAllocator(model);
      const node = createNode({
        ...intent.input,
        label: intent.input.label ?? nextLabel(),
        order: nextOrder(),
      });
      return { ...model, nodes: [...model.nodes, node] };
    }
    case "add-edge": {
      const edge = createEdge(intent.input);

      if (!canUseEdgeEndpoints(model, edge.source, edge.target)) {
        return model;
      }

      return { ...model, edges: [...model.edges, edge] };
    }
    case "delete-selection": {
      const nodeIds = new Set(intent.selection.nodeIds);
      const edgeIds = new Set(intent.selection.edgeIds);
      return {
        ...model,
        nodes: nodeIds.size
          ? model.nodes.filter((node) => !nodeIds.has(node.id))
          : model.nodes,
        edges: model.edges.filter(
          (edge) =>
            !edgeIds.has(edge.id) &&
            !nodeIds.has(edge.source) &&
            !nodeIds.has(edge.target),
        ),
      };
    }
    case "update-node": {
      const index = model.nodes.findIndex((node) => node.id === intent.nodeId);
      const node = model.nodes[index];
      if (!node) return model;
      return {
        ...model,
        nodes: model.nodes.with(index, mergeGraphFields(node, intent.patch)),
      };
    }
    case "set-nodes-color": {
      return {
        ...model,
        nodes: colorElements(model.nodes, intent.nodeIds, intent.color),
      };
    }
    case "update-edge": {
      const index = model.edges.findIndex((edge) => edge.id === intent.edgeId);
      const edge = model.edges[index];
      if (!edge) return model;
      const nextSource = intent.patch.source ?? edge.source;
      const nextTarget = intent.patch.target ?? edge.target;
      if (
        nextSource &&
        nextTarget &&
        !canUseEdgeEndpoints(model, nextSource, nextTarget, intent.edgeId)
      ) {
        return model;
      }

      return {
        ...model,
        edges: model.edges.with(index, mergeGraphFields(edge, intent.patch)),
      };
    }
    case "set-edges-color": {
      return {
        ...model,
        edges: colorElements(model.edges, intent.edgeIds, intent.color),
      };
    }
    case "set-selection-colors": {
      return {
        ...model,
        nodes: intent.nodeIds.length
          ? colorElements(model.nodes, intent.nodeIds, intent.nodeColor)
          : model.nodes,
        edges: intent.edgeIds.length
          ? colorElements(model.edges, intent.edgeIds, intent.edgeColor)
          : model.edges,
      };
    }
    case "reverse-edges": {
      const idSet = new Set(intent.edgeIds);
      if (!idSet.size) return model;
      const accept = createEdgeBatchFilter(model, idSet);
      return {
        ...model,
        edges: model.edges.map((edge) =>
          idSet.has(edge.id) && accept(edge.target, edge.source)
            ? { ...edge, source: edge.target, target: edge.source }
            : edge,
        ),
      };
    }
    case "update-settings": {
      const settings = { ...model.settings, ...intent.patch };
      return {
        ...model,
        nodes: adjustNodeLabelsForIndexBase(
          model.nodes,
          model.settings.indexBase,
          settings.indexBase,
        ),
        edges: settings.weighted
          ? model.edges.map((edge) =>
              edge.weight == null || edge.weight.trim() === ""
                ? { ...edge, weight: "1" }
                : edge,
            )
          : model.edges,
        settings,
      };
    }
    case "move-nodes":
      return {
        ...model,
        nodes: model.nodes.map((node) => {
          const position = Object.hasOwn(intent.after, node.id)
            ? intent.after[node.id]
            : undefined;
          return position ? { ...node, x: position.x, y: position.y } : node;
        }),
      };
    case "put-graph-elements": {
      const nodeIds = new Set(intent.nodes.map((node) => node.id));
      const nodes = nodeIds.size
        ? [
            ...model.nodes.filter((node) => !nodeIds.has(node.id)),
            ...intent.nodes,
          ]
        : model.nodes;
      if (!intent.edges.length) return { ...model, nodes };
      const edgeIds = new Set(intent.edges.map((edge) => edge.id));
      const baseModel = {
        ...model,
        nodes,
        edges: model.edges.filter((edge) => !edgeIds.has(edge.id)),
      };
      const nextEdges = filterAddableEdges(baseModel, intent.edges);

      return {
        ...baseModel,
        edges: [...baseModel.edges, ...nextEdges],
      };
    }
  }
}

function colorElements<T extends { id: string; color?: GraphColor }>(
  elements: T[],
  ids: string[],
  color: GraphColor,
) {
  const idSet = new Set(ids);
  const nextColor = color === "paper" ? undefined : color;
  return elements.map((element) => {
    if (!idSet.has(element.id) || element.color === nextColor) return element;
    const next = { ...element };
    if (nextColor === undefined) delete next.color;
    else next.color = nextColor;
    return next;
  });
}

function adjustNodeLabelsForIndexBase(
  nodes: GraphModel["nodes"],
  previousIndexBase: GraphSettings["indexBase"],
  nextIndexBase: GraphSettings["indexBase"],
) {
  if (previousIndexBase === nextIndexBase) {
    return nodes;
  }

  const delta = nextIndexBase - previousIndexBase;

  return nodes.map((node) => {
    if (!/^-?\d+$/.test(node.label)) {
      return node;
    }

    return {
      ...node,
      label: (BigInt(node.label) + BigInt(delta)).toString(),
    };
  });
}

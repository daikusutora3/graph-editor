import { encodeCytoscapeId } from "./cytoscape-ids";
import type { ElementDefinition } from "cytoscape";
import {
  defaultEdgeRoutingMeta,
  type EdgeRoutingMeta,
  type EdgeRoutes,
  type EdgeRoutingOptions,
} from "../../core/layout/edge-routing";
import { normalizeLoopStepSize } from "../../core/layout/loop-geometry";
import type {
  EdgeId,
  GraphColor,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../../core/graph/model";
import { edgeDisplayLabel } from "../../core/graph/selectors";
import { computeCytoscapeEdgeRoutingMeta } from "./cytoscape-routing";

type CytoscapeNodeData = {
  id: NodeId;
  label: string;
  displayLabel: string;
  order: number;
  color: GraphColor;
};

type CytoscapeEdgeData = {
  id: EdgeId;
  source: NodeId;
  target: NodeId;
  label: string;
  weight?: string;
  color: GraphColor;
  bow: number;
  controlPointDistances: readonly number[];
  controlPointWeights: readonly number[];
  duplicate: boolean;
  loopDirection: string;
  loopSweep: string;
  loopStepSize: number;
};

export type CytoscapeElementOptions = {
  edgeRoutingMeta?: EdgeRoutes;
  edgeRoutingOptions?: EdgeRoutingOptions;
};

export function graphModelToCytoscapeElements(
  model: GraphModel,
  options: CytoscapeElementOptions = {},
): ElementDefinition[] {
  const edgeMeta =
    options.edgeRoutingMeta ??
    computeCytoscapeEdgeRoutingMeta(model, options.edgeRoutingOptions);

  return [
    ...model.nodes.map((node) =>
      nodeToCytoscapeElement(node, model.settings.showNodeLabels),
    ),
    ...model.edges.map((edge) =>
      edgeToCytoscapeElement(
        edge,
        model.settings.directed,
        model.settings.weighted,
        edgeMeta.get(edge.id) ?? defaultEdgeRoutingMeta,
      ),
    ),
  ];
}

export function nodeDisplayLabel(label: string, showNodeLabels: boolean) {
  return showNodeLabels ? label : "";
}

function nodeToCytoscapeElement(
  node: GraphNode,
  showNodeLabels: boolean,
): ElementDefinition {
  return {
    group: "nodes",
    classes: [colorClass(node.color)].filter(Boolean).join(" "),
    data: {
      id: encodeCytoscapeId(node.id),
      label: node.label,
      displayLabel: nodeDisplayLabel(node.label, showNodeLabels),
      order: node.order,
      color: node.color ?? "paper",
    } satisfies CytoscapeNodeData,
    position: {
      x: node.x,
      y: node.y,
    },
  };
}

function edgeToCytoscapeElement(
  edge: GraphEdge,
  directed = false,
  weighted = false,
  routingMeta: EdgeRoutingMeta = defaultEdgeRoutingMeta,
): ElementDefinition {
  return {
    group: "edges",
    classes: [
      directed ? "directed" : "",
      routingMeta.duplicate ? "multi" : "",
      colorClass(edge.color),
    ]
      .filter(Boolean)
      .join(" "),
    data: {
      id: encodeCytoscapeId(edge.id),
      source: encodeCytoscapeId(edge.source),
      target: encodeCytoscapeId(edge.target),
      label: edgeDisplayLabel(edge, weighted),
      weight: edge.weight,
      color: edge.color ?? "paper",
      bow: edge.routing?.bowPx ?? routingMeta.bowPx,
      controlPointDistances:
        edge.routing?.bowPx !== undefined
          ? [edge.routing.bowPx]
          : routingMeta.controlPointDistancesPx,
      controlPointWeights:
        edge.routing?.bowPx !== undefined
          ? [edge.routing.bowT ?? 0.5]
          : routingMeta.controlPointWeights,
      duplicate: routingMeta.duplicate,
      loopDirection: `${routingMeta.loopDirectionDeg}deg`,
      loopSweep: `${routingMeta.loopSweepDeg}deg`,
      loopStepSize: normalizeLoopStepSize(routingMeta.loopStepSizePx),
    } satisfies CytoscapeEdgeData,
  };
}

function colorClass(color: GraphColor | undefined) {
  return color && color !== "paper" ? `color-${color}` : "";
}

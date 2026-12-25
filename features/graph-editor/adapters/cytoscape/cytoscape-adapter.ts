import {
  measureNodeWidth,
  withMeasuredNodeGeometry,
} from "../browser/node-geometry";
import { refreshCytoscapeGeometry } from "./graph-canvas-geometry-refresh";
import { toGraphPosition } from "./cytoscape-coordinates";
import {
  decodeCytoscapeId,
  encodeCytoscapeId,
  getCytoscapeElement,
} from "./cytoscape-ids";
import type {
  Core,
  Css,
  ElementDefinition,
  NodeSingular,
  StylesheetJson,
} from "cytoscape";

import {
  computeEdgeRouting,
  createEdgeRoutingTask,
  defaultEdgeRoutingMeta,
  type EdgeRoutingMeta,
  type EdgeRoutingOptions,
} from "../../core/layout/edge-routing";
import { normalizeLoopStepSize } from "../../core/layout/edge-routing-loops";
import { interactiveRerouteEdgeIdsTask } from "../../core/layout/interactive-routing";
import type {
  EdgeId,
  GraphColor,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../../core/graph/model";
import { EDGE_WIDTH, NODE_BORDER_WIDTH } from "../../core/view/graph-paint";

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

export type GraphCanvasPalette = {
  selectionBoxBorder: string;
  selectionBoxFill: string;
  node: string;
  nodeBorder: string;
  nodeText: string;
  nodeWhite: string;
  nodeBlack: string;
  nodeRed: string;
  nodeYellow: string;
  nodeBlue: string;
  nodeGreen: string;
  nodePink: string;
  edge: string;
  edgeWhite: string;
  edgeBlack: string;
  edgeRed: string;
  edgeYellow: string;
  edgeBlue: string;
  edgeGreen: string;
  edgePink: string;
  labelBg: string;
  active: string;
  selectionRing: string;
  selectedNode: string;
  selectedNodeText: string;
  activeOpacity: number;
  fontFamily: string;
  nodeSize: number;
  nodeFontSize: number;
  edgeFontSize: number;
  labelPadding: number;
};

export type CytoscapeElementOptions = {
  edgeRoutingMeta?: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  edgeRoutingOptions?: EdgeRoutingOptions;
};

/** Drawn outside the node border or edge line, so both keep their own colors. */
const SELECTION_RING_WIDTH = 2;
const SELECTION_RING_OFFSET = 2;
/** Zoomed out further, the ring grows so that the selection can still be seen. */
const SELECTION_RING_MIN_ZOOM = 0.75;
/** Width Cytoscape draws an arrowhead of scale 1 on a line of EDGE_WIDTH. */
const ARROWHEAD_WIDTH = 8.7;
const PREVIEW_EDGE_WIDTH = 3.5;
const PREVIEW_EDGE_ARROW_SCALE = EDGE_WIDTH / PREVIEW_EDGE_WIDTH;
const MULTI_EDGE_WIDTH = EDGE_WIDTH;
const SELECTED_EDGE_SELECTORS = [
  "edge:selected",
  "edge.color-yellow:selected",
  "edge.color-white:selected",
  "edge.color-black:selected",
  "edge.color-red:selected",
  "edge.color-blue:selected",
  "edge.color-green:selected",
  "edge.color-pink:selected",
];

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

export function computeCytoscapeEdgeRoutingMeta(
  model: GraphModel,
  edgeRoutingOptions?: EdgeRoutingOptions,
) {
  return computeEdgeRouting(
    withMeasuredNodeGeometry(model),
    edgeRoutingOptions,
  );
}

export function syncCytoscapeEdgeRoutingData(
  cy: Core,
  model: GraphModel,
  edgeRoutingOptions?: EdgeRoutingOptions,
  interaction?: {
    movedNodeIds: ReadonlySet<NodeId>;
    previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  },
) {
  const task = createCytoscapeRoutingTask(
    cy,
    model,
    edgeRoutingOptions,
    interaction,
  );
  let step = task.next();
  while (!step.done) step = task.next();
  refreshCytoscapeGeometry(applyCytoscapeRoutingMeta(cy, step.value));
  return step.value;
}

export function* createCytoscapeRoutingTask(
  cy: Core,
  model: GraphModel,
  edgeRoutingOptions?: EdgeRoutingOptions,
  interaction?: {
    movedNodeIds: ReadonlySet<NodeId>;
    previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  },
): Generator<void, Map<EdgeId, EdgeRoutingMeta>> {
  const positionedModel = withMeasuredNodeGeometry(
    graphModelWithCytoscapeNodePositions(cy, model),
  );
  const rerouteEdgeIds = interaction
    ? yield* interactiveRerouteEdgeIdsTask(
        {
          ...positionedModel,
          nodes: [
            ...positionedModel.nodes,
            ...withMeasuredNodeGeometry({
              ...model,
              nodes: model.nodes.filter((node) =>
                interaction.movedNodeIds.has(node.id),
              ),
            }).nodes,
          ],
        },
        interaction.previousMeta,
        interaction.movedNodeIds,
      )
    : null;
  return yield* createEdgeRoutingTask(
    positionedModel,
    interaction
      ? {
          ...edgeRoutingOptions,
          previousMeta: interaction.previousMeta,
          rerouteEdgeIds,
        }
      : edgeRoutingOptions,
  );
}

export function applyCytoscapeRoutingMeta(
  cy: Core,
  edgeRoutingMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>,
) {
  const changed = cy.collection();
  cy.edges().forEach((edge) => {
    const meta = edgeRoutingMeta.get(decodeCytoscapeId(edge.id()));

    if (!meta || !edgeRoutingDataChanged(edge.data(), meta)) {
      return;
    }

    edge.data({
      bow: meta.bowPx,
      controlPointDistances: meta.controlPointDistancesPx,
      controlPointWeights: meta.controlPointWeights,
      duplicate: meta.duplicate,
      loopDirection: `${meta.loopDirectionDeg}deg`,
      loopSweep: `${meta.loopSweepDeg}deg`,
      loopStepSize: normalizeLoopStepSize(meta.loopStepSizePx),
    });
    changed.merge(edge);
  });
  return changed;
}

function graphModelWithCytoscapeNodePositions(
  cy: Core,
  model: GraphModel,
): GraphModel {
  return {
    ...model,
    nodes: model.nodes.map((node) => {
      const cyNode = getCytoscapeElement(cy, node.id);

      if (cyNode.empty() || !cyNode.isNode()) {
        return node;
      }

      const position = toGraphPosition(cy, cyNode.position());

      return {
        ...node,
        x: position.x,
        y: position.y,
      };
    }),
  };
}

function edgeRoutingDataChanged(
  data: Record<string, unknown>,
  meta: EdgeRoutingMeta,
) {
  return (
    data.bow !== meta.bowPx ||
    !sameNumericArray(
      data.controlPointDistances,
      meta.controlPointDistancesPx,
    ) ||
    !sameNumericArray(data.controlPointWeights, meta.controlPointWeights) ||
    data.duplicate !== meta.duplicate ||
    data.loopDirection !== `${meta.loopDirectionDeg}deg` ||
    data.loopSweep !== `${meta.loopSweepDeg}deg` ||
    data.loopStepSize !== normalizeLoopStepSize(meta.loopStepSizePx)
  );
}

/**
 * The text a node draws. While a node is renamed, the inline editor writes the
 * draft into `displayLabel` so the node itself shows and sizes to it; when
 * editing ends it is reset with this function from the model's label.
 */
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
      label: edge.label ?? (weighted ? (edge.weight ?? "1") : ""),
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

export function createGraphCanvasStylesheet(
  palette: GraphCanvasPalette,
  arrowScale = 1,
): StylesheetJson {
  const normalArrowScale = clampArrowScale(arrowScale);
  const previewArrowScale = normalArrowScale * PREVIEW_EDGE_ARROW_SCALE;
  const edgeOutlineWidth = growWithRing(SELECTION_RING_WIDTH * 2);
  return [
    {
      selector: "core",
      style: cytoscapeStyle({
        "active-bg-opacity": 0,
        "selection-box-border-color": palette.selectionBoxBorder,
        "selection-box-color": palette.selectionBoxFill,
        "selection-box-opacity": 0.28,
      }),
    },
    {
      selector: ":active",
      style: cytoscapeStyle({
        "overlay-opacity": 0,
        "overlay-padding": 0,
      }),
    },
    {
      selector: "node",
      style: cytoscapeStyle({
        shape: "round-rectangle",
        "corner-radius": `${palette.nodeSize / 2}px`,
        width: (node: NodeSingular) =>
          measureNodeWidth(node.data("displayLabel") as string, palette),
        height: palette.nodeSize,
        "background-color": palette.node,
        "background-opacity": 1,
        "border-color": palette.nodeBorder,
        "border-width": NODE_BORDER_WIDTH,
        color: palette.nodeText,
        content: "data(displayLabel)",
        "box-selection": "contain",
        "font-family": palette.fontFamily,
        "font-size": palette.nodeFontSize,
        "font-weight": 600,
        "text-halign": "center",
        "text-valign": "center",
        "text-outline-color": palette.node,
        "text-outline-width": 0,
        "text-wrap": "none",
        "underlay-shape": "round-rectangle",
        "underlay-corner-radius": `${palette.nodeSize / 2 + 5}px`,
      }),
    },
    {
      selector: "node.color-white",
      style: cytoscapeStyle({
        "background-color": palette.nodeWhite,
        "border-color": palette.edge,
        "text-outline-color": palette.nodeWhite,
        color: "#111827",
      }),
    },
    {
      selector: "node.color-black",
      style: cytoscapeStyle({
        "background-color": palette.nodeBlack,
        "border-color": palette.edge,
        "text-outline-color": palette.nodeBlack,
        color: "#f8fafc",
      }),
    },
    {
      selector: "node.color-red",
      style: cytoscapeStyle({
        "background-color": palette.nodeRed,
        "border-color": palette.edgeRed,
        "text-outline-color": palette.nodeRed,
      }),
    },
    {
      selector: "node.color-yellow",
      style: cytoscapeStyle({
        "background-color": palette.nodeYellow,
        "border-color": palette.edgeYellow,
        "text-outline-color": palette.nodeYellow,
      }),
    },
    {
      selector: "node.color-blue",
      style: cytoscapeStyle({
        "background-color": palette.nodeBlue,
        "border-color": palette.edgeBlue,
        "text-outline-color": palette.nodeBlue,
      }),
    },
    {
      selector: "node.color-green",
      style: cytoscapeStyle({
        "background-color": palette.nodeGreen,
        "border-color": palette.edgeGreen,
        "text-outline-color": palette.nodeGreen,
      }),
    },
    {
      selector: "node.color-pink",
      style: cytoscapeStyle({
        "background-color": palette.nodePink,
        "border-color": palette.edgePink,
        "text-outline-color": palette.nodePink,
      }),
    },
    {
      selector: "node.range-preview",
      style: cytoscapeStyle({
        "border-color": palette.active,
        "border-width": 4,
        "underlay-color": palette.active,
        "underlay-opacity": palette.activeOpacity * 0.6,
        "underlay-padding": 5,
        "z-index": 18,
      }),
    },
    {
      selector: "edge",
      style: cytoscapeStyle({
        width: EDGE_WIDTH,
        "curve-style": "unbundled-bezier",

        "edge-distances": "node-position",
        "control-point-distances": "data(controlPointDistances)",
        "control-point-weights": "data(controlPointWeights)",
        "loop-direction": "data(loopDirection)",
        "loop-sweep": "data(loopSweep)",
        "line-color": palette.edge,
        "line-opacity": 1,
        "target-arrow-color": palette.edge,
        "target-arrow-shape": "none",
        "arrow-scale": normalArrowScale,
        "box-selection": "contain",
        label: "data(label)",
        "font-family": palette.fontFamily,
        "font-size": palette.edgeFontSize,
        "font-weight": 600,
        color: palette.nodeText,
        "text-background-color": palette.labelBg,
        "text-background-opacity": 1,
        "text-background-shape": "round-rectangle",
        "text-background-padding": palette.labelPadding,
        "text-rotation": "none",
      }),
    },
    {
      selector: "edge:loop",
      style: cytoscapeStyle({
        "control-point-step-size": "data(loopStepSize)",
      }),
    },
    {
      selector: "edge.directed",
      style: cytoscapeStyle({
        "target-arrow-shape": "triangle",
      }),
    },
    {
      selector: "edge.label-editing",
      style: cytoscapeStyle({
        label: "",
      }),
    },
    {
      selector: "edge.color-white",
      style: cytoscapeStyle({
        "line-color": palette.edgeWhite,
        "target-arrow-color": palette.edgeWhite,
      }),
    },
    {
      selector: "edge.color-black",
      style: cytoscapeStyle({
        "line-color": palette.edgeBlack,
        "target-arrow-color": palette.edgeBlack,
      }),
    },
    {
      selector: "edge.color-red",
      style: cytoscapeStyle({
        "line-color": palette.edgeRed,
        "target-arrow-color": palette.edgeRed,
      }),
    },
    {
      selector: "edge.color-yellow",
      style: cytoscapeStyle({
        "line-color": palette.edgeYellow,
        "target-arrow-color": palette.edgeYellow,
      }),
    },
    {
      selector: "edge.color-blue",
      style: cytoscapeStyle({
        "line-color": palette.edgeBlue,
        "target-arrow-color": palette.edgeBlue,
      }),
    },
    {
      selector: "edge.color-green",
      style: cytoscapeStyle({
        "line-color": palette.edgeGreen,
        "target-arrow-color": palette.edgeGreen,
      }),
    },
    {
      selector: "edge.color-pink",
      style: cytoscapeStyle({
        "line-color": palette.edgePink,
        "target-arrow-color": palette.edgePink,
      }),
    },
    {
      selector: "edge.range-preview",
      style: cytoscapeStyle({
        width: PREVIEW_EDGE_WIDTH,
        "arrow-scale": previewArrowScale,
        "line-color": palette.active,
        "line-opacity": 0.72,
        "target-arrow-color": palette.active,
        "z-index": 16,
      }),
    },
    {
      selector: "edge.multi",
      style: cytoscapeStyle({
        width: MULTI_EDGE_WIDTH,
      }),
    },
    {
      selector: "node:selected",
      style: cytoscapeStyle({
        "outline-color": palette.selectionRing,
        "outline-width": growWithRing(SELECTION_RING_WIDTH),
        "outline-offset": growWithRing(SELECTION_RING_OFFSET),
        "underlay-color": palette.active,
        "underlay-opacity": palette.activeOpacity,
        "underlay-padding": 5,
      }),
    },

    ...SELECTED_EDGE_SELECTORS.map((selector) => ({
      selector,
      style: cytoscapeStyle({
        color: palette.selectionRing,
        // Follows both sides of the line, like the ring around selected
        // nodes. There is no gap: whether an underlay is drawn above or below
        // the outline depends on Cytoscape's texture cache.
        "line-outline-color": palette.selectionRing,
        "line-outline-width": edgeOutlineWidth,
        // The arrowhead has to stand out from the outline as far as it normally
        // does from the line, or the direction gets lost.
        "arrow-scale": (edge: DrawnElement) =>
          normalArrowScale + edgeOutlineWidth(edge) / ARROWHEAD_WIDTH,
        "underlay-opacity": 0,
        "z-index": 20,
      }),
    })),
    {
      selector: ".edge-source",
      style: cytoscapeStyle({
        "border-color": palette.active,
        "underlay-color": palette.active,
        "underlay-opacity": palette.activeOpacity,
        "underlay-padding": 5,
      }),
    },
  ];
}

/** Grows in steps, so that zooming seldom has to draw the selection anew. */
export function readSelectionRingScale(cy: Core) {
  const missing = Math.log2(SELECTION_RING_MIN_ZOOM / cy.zoom());
  return missing > 0 ? 2 ** (Math.ceil(missing * 2) / 2) : 1;
}

type DrawnElement = { cy: () => Core };

function growWithRing(width: number) {
  return (element: DrawnElement) =>
    width * readSelectionRingScale(element.cy());
}

function sameNumericArray(value: unknown, expected: readonly number[]) {
  if (!Array.isArray(value) || value.length !== expected.length) {
    return false;
  }

  return value.every(
    (item, index) => typeof item === "number" && item === expected[index],
  );
}

function clampArrowScale(value: number) {
  if (!Number.isFinite(value)) {
    return 1;
  }

  return Math.min(2, Math.max(0.6, value));
}

function cytoscapeStyle(
  style: Record<string, string | number | ((node: NodeSingular) => number)>,
) {
  return style as Css.Node | Css.Edge | Css.Core;
}

function colorClass(color: GraphColor | undefined) {
  return color && color !== "paper" ? `color-${color}` : "";
}

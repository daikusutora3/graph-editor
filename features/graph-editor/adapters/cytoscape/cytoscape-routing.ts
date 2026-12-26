import { withMeasuredNodeGeometry } from "../browser/node-geometry";
import { toGraphPosition } from "./cytoscape-coordinates";
import { decodeCytoscapeId, getCytoscapeElement } from "./cytoscape-ids";
import type { Core } from "cytoscape";
import {
  computeEdgeRouting,
  type EdgeRoutingMeta,
  type EdgeRoutingOptions,
} from "../../core/layout/edge-routing";
import { normalizeLoopStepSize } from "../../core/layout/edge-routing-loops";
import type { EdgeId, GraphModel, NodeId } from "../../core/graph/model";

export function computeCytoscapeEdgeRoutingMeta(
  model: GraphModel,
  edgeRoutingOptions?: EdgeRoutingOptions,
) {
  return computeEdgeRouting(
    withMeasuredNodeGeometry(model),
    edgeRoutingOptions,
  );
}

export function prepareCytoscapeRouting(
  cy: Core,
  model: GraphModel,
  options: EdgeRoutingOptions = {},
  drag?: {
    movedNodeIds: ReadonlySet<NodeId>;
    previousMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  },
) {
  const positioned = graphModelWithCytoscapeNodePositions(cy, model);
  return {
    positioned,
    measured: withMeasuredNodeGeometry(positioned),
    options: drag ? { ...options, previousMeta: drag.previousMeta } : options,
    interaction: drag
      ? {
          movedNodeIds: drag.movedNodeIds,
          previousNodes: withMeasuredNodeGeometry({
            ...model,
            nodes: model.nodes.filter((node) => drag.movedNodeIds.has(node.id)),
          }).nodes,
        }
      : undefined,
  };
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

function sameNumericArray(value: unknown, expected: readonly number[]) {
  if (!Array.isArray(value) || value.length !== expected.length) {
    return false;
  }

  return value.every(
    (item, index) => typeof item === "number" && item === expected[index],
  );
}

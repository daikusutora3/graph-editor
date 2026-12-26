"use client";

import type { Core } from "cytoscape";
import { getCytoscapeElement } from "../adapters/cytoscape/cytoscape-ids";
import { useCallback, type RefObject } from "react";
import { updateEdgeCommand } from "../core/graph/graph-intents";
import { nudgeEdgeBend } from "../core/layout/edge-route-geometry";
import type { EdgeBend } from "./edge-hitbox-geometry";
import type { GraphIntent, GraphModel, EdgeId } from "../core/graph/model";
import type { CommandResult } from "../shell/state/history-atoms";
import type { EdgeRoutingMeta } from "../core/layout/edge-routing";

const BEND_STEP_PX = 48;

export function useCanvasEdgeBending({
  cyRef,
  edges,
  edgeRoutingMeta,
  executeCommand,
}: {
  cyRef: RefObject<Core | null>;
  edges: GraphModel["edges"];
  edgeRoutingMeta: ReadonlyMap<EdgeId, EdgeRoutingMeta>;
  executeCommand: (command: GraphIntent) => CommandResult;
}) {
  const getZoom = useCallback(() => cyRef.current?.zoom() ?? 1, [cyRef]);
  const renderedEdge = useCallback(
    (edgeId: EdgeId) => {
      const edge = cyRef.current
        ? getCytoscapeElement(cyRef.current, edgeId)
        : null;
      return edge && !edge.empty() && edge.isEdge() ? edge : null;
    },
    [cyRef],
  );
  const previewEdgeBow = useCallback(
    (edgeId: EdgeId, bend: EdgeBend) => {
      const edge = renderedEdge(edgeId);
      if (!edge) return null;

      edge.data({
        bow: bend.bowPx,
        controlPointDistances: [bend.bowPx],
        controlPointWeights: [bend.bowT],
      });

      const midpoint = edge.renderedMidpoint();

      return Number.isFinite(midpoint.x) && Number.isFinite(midpoint.y)
        ? { x: midpoint.x, y: midpoint.y }
        : null;
    },
    [renderedEdge],
  );
  const restoreEdgeRouting = useCallback(
    (edgeId: EdgeId) => {
      const meta = edgeRoutingMeta.get(edgeId);
      const edge = renderedEdge(edgeId);
      if (!meta || !edge) return;

      edge.data({
        bow: meta.bowPx,
        controlPointDistances: meta.controlPointDistancesPx,
        controlPointWeights: meta.controlPointWeights,
      });
    },
    [renderedEdge, edgeRoutingMeta],
  );
  const commitEdgeBend = useCallback(
    (edgeId: EdgeId, bend: EdgeBend) => {
      const result = executeCommand(
        updateEdgeCommand(edgeId, {
          routing: { bowPx: bend.bowPx, bowT: bend.bowT },
        }),
      );
      if (result.status === "rejected") restoreEdgeRouting(edgeId);
    },
    [executeCommand, restoreEdgeRouting],
  );
  const bendEdgeBy = useCallback(
    (edgeId: EdgeId, direction: -1 | 1) => {
      const edge = edges.find((candidate) => candidate.id === edgeId);
      if (!edge) return;
      const rendered = renderedEdge(edgeId);
      const routing = nudgeEdgeBend(
        edge.routing,
        rendered
          ? {
              controlPointDistancesPx: rendered.data("controlPointDistances"),
              controlPointWeights: rendered.data("controlPointWeights"),
            }
          : undefined,
        direction * BEND_STEP_PX,
      );
      if (routing) executeCommand(updateEdgeCommand(edgeId, { routing }));
    },
    [edges, executeCommand, renderedEdge],
  );
  const resetEdgeCurve = useCallback(
    (edgeId: EdgeId) =>
      executeCommand(updateEdgeCommand(edgeId, { routing: undefined })),
    [executeCommand],
  );

  return {
    getZoom,
    previewEdgeBow,
    restoreEdgeRouting,
    commitEdgeBend,
    bendEdgeBy,
    resetEdgeCurve,
  };
}

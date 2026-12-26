import type { GraphModel, GraphNode } from "../core/graph/model";
import {
  createEdgeRoutingTask,
  type EdgeRoutingOptions,
} from "../core/layout/edge-routing";
import { interactiveRerouteEdgeIdsTask } from "../core/layout/interactive-routing";
import type { RoutingInteraction } from "./worker-protocol";

export function restoreRoutingInteractionNodes(
  model: GraphModel,
  interaction: RoutingInteraction,
): GraphNode[] {
  return [...model.nodes, ...interaction.previousNodes];
}

// Worker execution and local continuation use the same measured input,
// including both positions of every moved node.
export function* createRoutingJobTask(
  model: GraphModel,
  options: EdgeRoutingOptions,
  interaction?: RoutingInteraction,
) {
  if (!interaction) return yield* createEdgeRoutingTask(model, options);
  const rerouteEdgeIds = yield* interactiveRerouteEdgeIdsTask(
    { ...model, nodes: restoreRoutingInteractionNodes(model, interaction) },
    options.previousMeta ?? new Map(),
    interaction.movedNodeIds,
  );
  return yield* createEdgeRoutingTask(model, { ...options, rerouteEdgeIds });
}

import {
  applyCytoscapeRoutingMeta,
  prepareCytoscapeRouting,
} from "../../features/graph-editor/adapters/cytoscape/cytoscape-routing";
import { refreshCytoscapeGeometry } from "../../features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { createRoutingJobTask } from "../../features/graph-editor/compute/routing-interaction";
import { runTask } from "@/features/graph-editor/compute/run-in-slices";

export function* createCytoscapeRoutingTask(
  ...args: Parameters<typeof prepareCytoscapeRouting>
) {
  const { measured, options, interaction } = prepareCytoscapeRouting(...args);
  return yield* createRoutingJobTask(measured, options, interaction);
}

export function syncCytoscapeEdgeRoutingData(
  ...args: Parameters<typeof createCytoscapeRoutingTask>
) {
  const routes = runTask(createCytoscapeRoutingTask(...args));
  refreshCytoscapeGeometry(applyCytoscapeRoutingMeta(args[0], routes));
  return routes;
}

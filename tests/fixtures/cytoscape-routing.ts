import {
  applyCytoscapeRoutingMeta,
  createCytoscapeRoutingTask,
} from "../../features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { refreshCytoscapeGeometry } from "../../features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import { runTask } from "./run-task";

export function syncCytoscapeEdgeRoutingData(
  ...args: Parameters<typeof createCytoscapeRoutingTask>
) {
  const routes = runTask(createCytoscapeRoutingTask(...args));
  refreshCytoscapeGeometry(applyCytoscapeRoutingMeta(args[0], routes));
  return routes;
}

import type { GraphModel } from "../core/graph/model";
import { createEdgeRoutingTask } from "../core/layout/edge-routing";
import { createTikzTask } from "./tikz/tikz-write";

export function* createTikzExportTask(
  model: GraphModel,
): Generator<void, string> {
  if (model.nodes.length === 0) return "";
  const routes = yield* createEdgeRoutingTask(model, {
    mode: model.settings.autoEdgeRouting ? "quality" : "simple",
  });
  return (yield* createTikzTask(model, routes)).text;
}

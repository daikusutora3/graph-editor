import type {
  GraphModel,
  GraphSettings,
} from "../../features/graph-editor/core/graph/model";
import {
  normalizeSampleParameters,
  type SampleParameterValues,
} from "../../features/graph-editor/samples/sample-parameters";
import {
  createSampleGraph,
  type SampleGraphKind,
} from "../../features/graph-editor/samples/sample-graphs";

export function createConfiguredSampleGraph(
  kind: SampleGraphKind,
  values: SampleParameterValues = {},
  settings: Partial<GraphSettings> = {},
): GraphModel {
  return createSampleGraph(
    kind,
    settings,
    normalizeSampleParameters(kind, values),
  );
}

export function createDefaultSample(kind: SampleGraphKind) {
  return createSampleGraph(kind, {
    directed: false,
    weighted: false,
    indexBase: 0,
  });
}

export function nodesByOrder(model: GraphModel) {
  return [...model.nodes].sort((a, b) => a.order - b.order);
}

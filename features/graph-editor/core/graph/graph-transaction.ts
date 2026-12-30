import { serializeGraphModel } from "./graph-json";
import { graphIntentLabel } from "./graph-intents";
import { createGraphPatches } from "./graph-patch";
import { reduceGraphIntent } from "./graph-reducer";
import type { GraphIntent, GraphModel, GraphTransaction } from "./model";

export type PreparedGraphTransaction = {
  after: GraphModel;
  serialized: string;
  transaction: GraphTransaction;
};

export function prepareGraphTransaction(
  before: GraphModel,
  intent: GraphIntent,
  beforeRevision: number,
): PreparedGraphTransaction | null {
  const after = reduceGraphIntent(before, intent);
  if (intent.type === "put-graph-elements" && intent.edges.length) {
    const afterIds = new Set(after.edges.map((edge) => edge.id));
    if (intent.edges.some((edge) => !afterIds.has(edge.id)))
      throw new Error("Graph operation would drop edges");
  }
  const serialized = serializeGraphModel(after);
  const { forward, backward } = createGraphPatches(before, after);

  if (!forward.nodes && !forward.edges && !forward.settings) {
    return null;
  }

  return {
    after,
    serialized,
    transaction: {
      label: graphIntentLabel(intent),
      forward,
      backward,
      beforeRevision,
      afterRevision: beforeRevision + 1,
    },
  };
}

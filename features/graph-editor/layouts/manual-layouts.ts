import { runTask } from "../compute/run-in-slices";
import { createForceLayoutTask, FORCE_LAYOUT_NODE_LIMIT } from "./layout-force";
import { layoutBfs, layoutRadial, layoutTree } from "./layout-traversal";
import { layoutBipartite, layoutDag, layoutScc } from "./layout-layered";
import { layoutConcentric, layoutGrid, layoutLine } from "./layout-basic";
import { resolveNodeOverlaps } from "./resolve-node-overlaps";
import { createMoveNodesCommand } from "../core/graph/graph-intents";
import { estimateNodeWidth, NODE_SIZE_PX } from "../core/graph/node-size";
import type { GraphModel, NodeId, NodePositionMap } from "../core/graph/model";
import {
  isBipartite,
  isDirectedAcyclic,
  isForest,
  orderedNodeIds,
} from "../core/graph/graph-analysis";
import {
  createNodeClearanceTask,
  layoutCircle,
  LAYOUT_CIRCLE_MIN_RADIUS,
} from "./layout-geometry";

type LayoutRuntimeDefinition = {
  kind: string;
  positions: (
    model: GraphModel,
    rootNodeId?: NodeId,
  ) => NodePositionMap | Generator<void, NodePositionMap>;
  disabledReason?: (model: GraphModel) => LayoutDisabledReason | null;
};

export type LayoutDisabledReason =
  | "emptyGraph"
  | "tooLargeGraph"
  | "notForest"
  | "dagRequiresDirected"
  | "notDag"
  | "notBipartite"
  | "sccRequiresDirected";

const manualLayoutDefinitions = [
  {
    kind: "force",
    positions: createForceLayoutTask,
    disabledReason: (model) =>
      model.nodes.length > FORCE_LAYOUT_NODE_LIMIT ? "tooLargeGraph" : null,
  },
  {
    kind: "circle",
    positions: (model) =>
      layoutCircle(orderedNodeIds(model), LAYOUT_CIRCLE_MIN_RADIUS),
  },
  {
    kind: "grid",
    positions: (model) => layoutGrid(orderedNodeIds(model)),
  },
  {
    kind: "bfs",
    positions: layoutBfs,
  },
  {
    kind: "tree",
    positions: layoutTree,
    disabledReason: (model) => (isForest(model) ? null : "notForest"),
  },
  {
    kind: "concentric",
    positions: layoutConcentric,
  },
  {
    kind: "dagLayer",
    positions: layoutDag,
    disabledReason: (model) => {
      if (!model.settings.directed) {
        return "dagRequiresDirected";
      }

      return isDirectedAcyclic(model) ? null : "notDag";
    },
  },
  {
    kind: "bipartite",
    positions: layoutBipartite,
    disabledReason: (model) => (isBipartite(model) ? null : "notBipartite"),
  },
  {
    kind: "scc",
    positions: layoutScc,
    disabledReason: (model) =>
      model.settings.directed ? null : "sccRequiresDirected",
  },
  {
    kind: "radial",
    positions: layoutRadial,
  },
  {
    kind: "line",
    positions: layoutLine,
  },
  {
    kind: "spread",
    positions: (model) => resolveNodeOverlaps(model).positions,
  },
] as const satisfies readonly LayoutRuntimeDefinition[];

export type LayoutKind = (typeof manualLayoutDefinitions)[number]["kind"];

export const layoutKinds = manualLayoutDefinitions.map(({ kind }) => kind);

export function createManualLayoutCommand(
  model: GraphModel,
  kind: LayoutKind,
  rootNodeId?: NodeId,
) {
  return runTask(createManualLayoutTask(model, kind, rootNodeId));
}

export function* createManualLayoutTask(
  model: GraphModel,
  kind: LayoutKind,
  rootNodeId?: NodeId,
): Generator<void, ReturnType<typeof createMoveNodesCommand>> {
  const runtime = getLayoutRuntime(kind);
  let positions =
    runtime.kind === "force"
      ? yield* runtime.positions(model)
      : runtime.positions(model, rootNodeId);

  // Spread has already resolved overlaps. Force accounts for standard-size nodes.
  const needsClearance =
    kind !== "spread" &&
    (kind !== "force" ||
      model.nodes.some((node) => estimateNodeWidth(node.label) > NODE_SIZE_PX));
  if (needsClearance) {
    const nodes = model.settings.showNodeLabels
      ? model.nodes
      : model.nodes.map((node) => ({ ...node, label: "" }));
    positions = yield* createNodeClearanceTask(positions, nodes);
  }
  return createMoveNodesCommand(`Apply ${kind} layout`, positions);
}

export function manualLayoutDisabledReasonCode(
  kind: LayoutKind,
  model: GraphModel,
): LayoutDisabledReason | null {
  if (model.nodes.length === 0) {
    return "emptyGraph";
  }

  const runtime: LayoutRuntimeDefinition = getLayoutRuntime(kind);
  return runtime.disabledReason?.(model) ?? null;
}

function getLayoutRuntime(kind: LayoutKind) {
  const runtime = manualLayoutDefinitions.find(
    (definition) => definition.kind === kind,
  );

  if (!runtime) {
    throw new Error(`Unknown layout kind: ${kind}`);
  }

  return runtime;
}

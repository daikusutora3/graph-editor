import { runTask } from "../compute/run-in-slices";
import { createForceLayoutTask, FORCE_LAYOUT_NODE_LIMIT } from "./layout-force";
import { layoutBfs, layoutRadial, layoutTree } from "./layout-traversal";
import { layoutBipartite, layoutDag, layoutScc } from "./layout-layered";
import { layoutConcentric, layoutGrid, layoutLine } from "./layout-basic";
import { resolveNodeOverlaps } from "./resolve-node-overlaps";
import { createMoveNodesCommand } from "../core/graph/graph-intents";
import { estimateNodeWidth, NODE_SIZE_PX } from "../core/graph/node-size";
import type { GraphModel, NodeId } from "../core/graph/model";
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

export type LayoutDisabledReason =
  | "emptyGraph"
  | "tooLargeGraph"
  | "notForest"
  | "dagRequiresDirected"
  | "notDag"
  | "notBipartite"
  | "sccRequiresDirected";

const layouts = {
  force: createForceLayoutTask,
  circle: (model: GraphModel) =>
    layoutCircle(orderedNodeIds(model), LAYOUT_CIRCLE_MIN_RADIUS),
  grid: (model: GraphModel) => layoutGrid(orderedNodeIds(model)),
  bfs: layoutBfs,
  tree: layoutTree,
  concentric: layoutConcentric,
  dagLayer: layoutDag,
  bipartite: layoutBipartite,
  scc: layoutScc,
  radial: layoutRadial,
  line: layoutLine,
  spread: (model: GraphModel) => resolveNodeOverlaps(model).positions,
};

export type LayoutKind = keyof typeof layouts;
export const layoutKinds = Object.keys(layouts) as LayoutKind[];

function checkLayout(kind: LayoutKind) {
  if (!Object.hasOwn(layouts, kind))
    throw new Error(`Unknown layout kind: ${kind}`);
}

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
  checkLayout(kind);
  let positions =
    kind === "force"
      ? yield* layouts.force(model)
      : layouts[kind](model, rootNodeId);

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

  checkLayout(kind);
  switch (kind) {
    case "force":
      return model.nodes.length > FORCE_LAYOUT_NODE_LIMIT
        ? "tooLargeGraph"
        : null;
    case "tree":
      return isForest(model) ? null : "notForest";
    case "dagLayer":
      if (!model.settings.directed) return "dagRequiresDirected";
      return isDirectedAcyclic(model) ? null : "notDag";
    case "bipartite":
      return isBipartite(model) ? null : "notBipartite";
    case "scc":
      return model.settings.directed ? null : "sccRequiresDirected";
    default:
      return null;
  }
}

import { ringPositions } from "../layouts/node-positions";
import {
  withNodePositions,
  gridPositions,
  circlePositions,
  binaryTreePositions,
  fixedPositions,
} from "./basic-samples";
import { orderedNodeIds } from "../core/graph/graph-analysis";
import type { GraphPosition } from "../core/graph/graph-coordinates";
import type { GraphModel, NodeId, NodePositionMap } from "../core/graph/model";
import type { SampleGraphKind } from "./sample-graphs";
import {
  pathPositions,
  starPositions,
  fanPositions,
  friendshipPositions,
  hypercubePositions,
  caterpillarPositions,
  mycielskiPositions,
} from "./positions/standard";
import { fixedSamplePoints } from "./positions/fixed";
import {
  gemPositions,
  dodecahedralPositions,
  petersenPositions,
  permutationPositions,
} from "./positions/structural";

type SampleLayout = (
  ids: NodeId[],
  values: Readonly<Record<string, number>>,
) => NodePositionMap;

export function applyPreferredSampleLayout(
  kind: SampleGraphKind,
  model: GraphModel,
  values: Readonly<Record<string, number>>,
): GraphModel {
  const layout = sampleLayoutByKind[kind];
  if (!layout) return model;
  const ids = orderedNodeIds(model);
  const positions =
    typeof layout === "function"
      ? layout(ids, values)
      : fixedPositions(ids, layout);
  return withNodePositions(model, positions);
}

const circle: SampleLayout = (ids) => circlePositions(ids);
const board: SampleLayout = (ids, { columns }) => gridPositions(ids, columns);

const sampleLayoutByKind: Partial<
  Record<SampleGraphKind, SampleLayout | readonly GraphPosition[]>
> = {
  ...fixedSamplePoints,
  path: (ids) => pathPositions(ids),
  cycle: circle,
  complete: circle,
  circle,
  paley: circle,
  edgeless: (ids) => gridPositions(ids),
  star: starPositions,
  claw: starPositions,
  tree: binaryTreePositions,
  permutation: permutationPositions,
  grid: board,
  knight: board,
  outerplanar: (nodeIds) => circlePositions(nodeIds, 210),
  gem: gemPositions,
  fan: fanPositions,
  friendship: (ids, { triangles }) => friendshipPositions(ids, triangles),
  hypercube: (ids, { dimension }) => hypercubePositions(ids, dimension),
  circularArc: (nodeIds) => circlePositions(nodeIds, 190),
  petersen: petersenPositions,
  caterpillar: (ids, { spine }) => caterpillarPositions(ids, spine),
  mycielski: mycielskiPositions,
  grotzsch: mycielskiPositions,
  kneser: (nodeIds) => circlePositions(nodeIds, 240),
  generalizedPetersen: (ids, { outerNodes }) => {
    const radius = Math.max(210, outerNodes * 24);
    return {
      ...ringPositions(
        ids.filter((id) => id.startsWith("o")),
        radius,
      ),
      ...ringPositions(
        ids.filter((id) => id.startsWith("i")),
        radius / 2,
      ),
    };
  },
  mobiusLadder: (nodeIds) => circlePositions(nodeIds, 210),
  dodecahedral: dodecahedralPositions,
};

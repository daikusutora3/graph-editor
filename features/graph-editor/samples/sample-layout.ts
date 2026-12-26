import {
  withNodePositions,
  gridPositions,
  circlePositions,
  binaryTreePositions,
  fixedPositions,
  type Point,
} from "./basic-samples";
import { orderedNodeIds } from "../core/graph/graph-analysis";
import type { GraphModel, NodeId } from "../core/graph/model";
import type { SampleGraphKind } from "./sample-graphs";
import {
  pathPositions,
  doubleCirclePositions,
  starPositions,
  bipartitePositions,
  chainPositions,
  multipartitePositions,
  splitPositions,
  fanPositions,
  friendshipPositions,
  hypercubePositions,
  caterpillarPositions,
  mycielskiPositions,
  knightPositions,
  subsetPairPositions,
} from "./positions/standard";
import {
  prismPositions,
  tetrahedralPositions,
  diamondPositions,
  pawPositions,
  bullPositions,
  houseXPositions,
  gemPositions,
  octahedralPositions,
  icosahedralPositions,
  moserSpindlePositions,
  dodecahedralPositions,
  clebschPositions,
  heawoodPositions,
} from "./positions/fixed";
import {
  chordalPositions,
  intervalPositions,
  cographPositions,
  lineGraphPositions,
  thresholdPositions,
  dagPositions,
  sccDemoPositions,
  flowNetworkPositions,
  weightedGraphPositions,
  barbellPositions,
  permutationPositions,
  comparabilityPositions,
  distanceHereditaryPositions,
  planarPositions,
  blockPositions,
  cactusPositions,
  seriesParallelPositions,
  partialKTreePositions,
} from "./positions/structural";
import { UNIT_DISK_POINTS } from "./generators/geometric";

export function applyPreferredSampleLayout(
  kind: SampleGraphKind,
  model: GraphModel,
): GraphModel {
  const nodeIds = orderedNodeIds(model);
  const layout = sampleLayoutByKind[kind];

  return layout ? layout(model, nodeIds) : model;
}

type SampleLayout = (model: GraphModel, nodeIds: NodeId[]) => GraphModel;

const byPosition =
  (positions: (nodeIds: NodeId[]) => Record<NodeId, Point>): SampleLayout =>
  (model, nodeIds) =>
    withNodePositions(model, positions(nodeIds));

const bipartiteLayout = (
  positions: (
    leftNodeIds: NodeId[],
    rightNodeIds: NodeId[],
  ) => Record<NodeId, Point>,
): SampleLayout =>
  byPosition((nodeIds) =>
    positions(
      nodeIds.filter((nodeId) => nodeId.startsWith("l")),
      nodeIds.filter((nodeId) => nodeId.startsWith("r")),
    ),
  );

const sampleLayoutByKind: Partial<Record<SampleGraphKind, SampleLayout>> = {
  path: byPosition(pathPositions),
  cycle: byPosition(circlePositions),
  complete: byPosition(circlePositions),
  circle: byPosition(circlePositions),
  paley: byPosition(circlePositions),
  edgeless: byPosition((nodeIds) => gridPositions(nodeIds, 3)),
  star: byPosition(starPositions),
  claw: byPosition(starPositions),
  tree: byPosition(binaryTreePositions),
  chordal: byPosition(chordalPositions),
  interval: byPosition(intervalPositions),
  threshold: byPosition(thresholdPositions),
  split: byPosition((nodeIds) =>
    splitPositions(nodeIds.slice(0, 3), nodeIds.slice(3)),
  ),
  cograph: byPosition(cographPositions),
  line: byPosition(lineGraphPositions),
  permutation: byPosition(permutationPositions),
  comparability: byPosition(comparabilityPositions),
  bipartite: bipartiteLayout(bipartitePositions),
  chain: bipartiteLayout(chainPositions),
  multipartite: byPosition((nodeIds) =>
    multipartitePositions(nodeIds, [1, 2, 3]),
  ),
  grid: byPosition((nodeIds) => gridPositions(nodeIds, 3)),
  knight: byPosition(knightPositions),
  unitDisk: byPosition((ids) => fixedPositions(ids, UNIT_DISK_POINTS)),
  distanceHereditary: byPosition(distanceHereditaryPositions),
  planar: byPosition(planarPositions),
  outerplanar: byPosition((nodeIds) => circlePositions(nodeIds, 210)),
  block: byPosition(blockPositions),
  cactus: byPosition(cactusPositions),
  seriesParallel: byPosition(seriesParallelPositions),
  partialKTree: byPosition(partialKTreePositions),
  prism: byPosition(prismPositions),
  crown: bipartiteLayout(bipartitePositions),
  dag: byPosition(dagPositions),
  sccDemo: byPosition(sccDemoPositions),
  flowNetwork: byPosition(flowNetworkPositions),
  weighted: byPosition(weightedGraphPositions),
  barbell: byPosition(barbellPositions),
  diamond: byPosition(diamondPositions),
  paw: byPosition(pawPositions),
  bull: byPosition(bullPositions),
  gem: byPosition(gemPositions),
  fan: byPosition(fanPositions),
  friendship: byPosition((nodeIds) => friendshipPositions(nodeIds, 3)),
  turan: byPosition((nodeIds) => multipartitePositions(nodeIds, [3, 3, 2])),
  hypercube: byPosition((nodeIds) => hypercubePositions(nodeIds, 4)),
  clebsch: byPosition(clebschPositions),
  houseX: byPosition(houseXPositions),
  tetrahedral: byPosition(tetrahedralPositions),
  octahedral: byPosition(octahedralPositions),
  icosahedral: byPosition(icosahedralPositions),
  circularArc: byPosition((nodeIds) => circlePositions(nodeIds, 190)),
  heawood: byPosition((nodeIds) =>
    heawoodPositions(
      nodeIds.filter((nodeId) => nodeId.startsWith("p")),
      nodeIds.filter((nodeId) => nodeId.startsWith("l")),
    ),
  ),
  caterpillar: byPosition((nodeIds) => caterpillarPositions(nodeIds, 5)),
  mycielski: byPosition(mycielskiPositions),
  grotzsch: byPosition(mycielskiPositions),
  kneser: byPosition((nodeIds) => circlePositions(nodeIds, 240)),
  johnson: byPosition(subsetPairPositions),
  generalizedPetersen: byPosition((nodeIds) =>
    doubleCirclePositions(
      nodeIds.filter((nodeId) => nodeId.startsWith("o")),
      nodeIds.filter((nodeId) => nodeId.startsWith("i")),
    ),
  ),
  mobiusLadder: byPosition((nodeIds) => circlePositions(nodeIds, 210)),
  dodecahedral: byPosition(dodecahedralPositions),
  moserSpindle: byPosition(moserSpindlePositions),
};

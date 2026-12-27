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
  splitPositions,
  fanPositions,
  friendshipPositions,
  hypercubePositions,
  caterpillarPositions,
  mycielskiPositions,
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
  petersenPositions,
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

type SampleLayout = (
  ids: NodeId[],
  values: Readonly<Record<string, number>>,
) => Record<NodeId, Point>;

export function applyPreferredSampleLayout(
  kind: SampleGraphKind,
  model: GraphModel,
  values: Readonly<Record<string, number>>,
): GraphModel {
  const layout = sampleLayoutByKind[kind];
  return layout
    ? withNodePositions(model, layout(orderedNodeIds(model), values))
    : model;
}

const circle: SampleLayout = (ids) => circlePositions(ids);
const board: SampleLayout = (ids, { columns }) => gridPositions(ids, columns);

const sampleLayoutByKind: Partial<Record<SampleGraphKind, SampleLayout>> = {
  path: (ids) => pathPositions(ids),
  cycle: circle,
  complete: circle,
  circle,
  paley: circle,
  edgeless: (ids) => gridPositions(ids),
  star: starPositions,
  claw: starPositions,
  tree: binaryTreePositions,
  chordal: chordalPositions,
  interval: intervalPositions,
  threshold: thresholdPositions,
  split: (nodeIds) => splitPositions(nodeIds.slice(0, 3), nodeIds.slice(3)),
  cograph: cographPositions,
  line: lineGraphPositions,
  permutation: permutationPositions,
  comparability: comparabilityPositions,
  grid: board,
  knight: board,
  unitDisk: (ids) => fixedPositions(ids, UNIT_DISK_POINTS),
  distanceHereditary: distanceHereditaryPositions,
  planar: planarPositions,
  outerplanar: (nodeIds) => circlePositions(nodeIds, 210),
  block: blockPositions,
  cactus: cactusPositions,
  seriesParallel: seriesParallelPositions,
  partialKTree: partialKTreePositions,
  prism: prismPositions,
  dag: dagPositions,
  sccDemo: sccDemoPositions,
  flowNetwork: flowNetworkPositions,
  weighted: weightedGraphPositions,
  barbell: barbellPositions,
  diamond: diamondPositions,
  paw: pawPositions,
  bull: bullPositions,
  gem: gemPositions,
  fan: fanPositions,
  friendship: (ids, { triangles }) => friendshipPositions(ids, triangles),
  hypercube: (ids, { dimension }) => hypercubePositions(ids, dimension),
  clebsch: clebschPositions,
  houseX: houseXPositions,
  tetrahedral: tetrahedralPositions,
  octahedral: octahedralPositions,
  icosahedral: icosahedralPositions,
  circularArc: (nodeIds) => circlePositions(nodeIds, 190),
  petersen: petersenPositions,
  caterpillar: (ids, { spine }) => caterpillarPositions(ids, spine),
  mycielski: mycielskiPositions,
  grotzsch: mycielskiPositions,
  kneser: (nodeIds) => circlePositions(nodeIds, 240),
  johnson: subsetPairPositions,
  generalizedPetersen: (ids, { outerNodes }) => {
    const radius = Math.max(210, outerNodes * 24);
    return doubleCirclePositions(
      ids.filter((id) => id.startsWith("o")),
      ids.filter((id) => id.startsWith("i")),
      radius,
      radius / 2,
    );
  },
  mobiusLadder: (nodeIds) => circlePositions(nodeIds, 210),
  dodecahedral: dodecahedralPositions,
  moserSpindle: moserSpindlePositions,
};

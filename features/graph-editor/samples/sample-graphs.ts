import {
  createCycleGraph,
  createGridGraph,
  createPathGraph,
  createTreeGraph,
} from "./basic-samples";
import { createGraphFromEdges } from "./generators/construction";
import type { GraphModel, GraphSettings } from "../core/graph/model";
import { algorithmicSampleFactories } from "./algorithmic-samples";
import { normalizeSampleParameters } from "./sample-parameters";
import { applyPreferredSampleLayout } from "./sample-layout";
import {
  createStarGraph,
  createCompleteGraph,
  createExactCrownGraph,
  createBipartiteGraph,
  createCompleteMultipartiteGraph,
  createKnightGraph,
  createWheelGraph,
  createLadderGraph,
  createFanGraph,
  createFriendshipGraph,
  turanPartSizes,
} from "./generators/standard";
import {
  createDisconnectedGraph,
  createHouseGraph,
  createButterflyGraph,
  createDiamondGraph,
  createPawGraph,
  createBullGraph,
  createGemGraph,
  createHouseXGraph,
  createCaterpillarGraph,
  createBarbellGraph,
} from "./generators/small";
import {
  createPrismGraph,
  createOctahedralGraph,
  createIcosahedralGraph,
  createHeawoodGraph,
  createGeneralizedPetersenGraph,
  createMobiusLadderGraph,
  createMoserSpindleGraph,
  createDodecahedralGraph,
} from "./generators/regular";
import {
  createChordalGraph,
  createIntervalGraph,
  createSplitGraph,
  createCographGraph,
  createThresholdGraph,
  createLineGraph,
  createPermutationGraph,
  createComparabilityGraph,
  createChainGraph,
  createDistanceHereditaryGraph,
  createPlanarGraph,
  createOuterplanarGraph,
  createBlockGraph,
  createCactusGraph,
  createSeriesParallelGraph,
  createPartialKTreeGraph,
} from "./generators/structural";
import {
  createCircleGraph,
  createCircularArcGraph,
  createUnitDiskGraph,
} from "./generators/geometric";
import {
  createCubeGraph,
  createHypercubeGraph,
  createMycielskiGraph,
  createSubsetGraph,
  createPaleyGraph,
  createClebschGraph,
} from "./generators/algebraic";
import {
  createDagGraph,
  createSccDemoGraph,
  createFlowNetworkGraph,
  createWeightedGraph,
} from "./generators/directed";
import {
  createRandomTreeGraph,
  createRandomDagGraph,
  createRandomConnectedGraph,
} from "./generators/random";

export type SampleGraphFactory = (
  settings: Partial<GraphSettings>,
  values: Readonly<Record<string, number>>,
) => GraphModel;
export type SampleGraphKind = keyof typeof sampleGraphFactories;

const sampleGraphFactories = {
  ...algorithmicSampleFactories,
  path: (settings, { nodes }) => createPathGraph(nodes, settings),
  cycle: (settings, { nodes }) => createCycleGraph(nodes, settings),
  edgeless: (settings, { nodes }) => createGraphFromEdges(nodes, [], settings),
  star: (settings, { nodes }) => createStarGraph(nodes - 1, settings),
  tree: (settings, { nodes }) => createTreeGraph(nodes, settings),
  complete: (settings, { nodes }) => createCompleteGraph(nodes, settings),
  bipartite: (settings, { left, right }) =>
    createBipartiteGraph(left, right, settings),
  multipartite: (settings) =>
    createCompleteMultipartiteGraph([1, 2, 3], settings),
  grid: (settings, { rows, columns }) =>
    createGridGraph(rows, columns, settings),
  disconnected: createDisconnectedGraph,
  wheel: (settings, { rim }) => createWheelGraph(rim, settings),
  ladder: (settings, { rungs }) => createLadderGraph(rungs, settings),
  cube: createCubeGraph,
  prism: createPrismGraph,
  crown: (settings, { nodes }) => createExactCrownGraph(nodes, settings),
  knight: (settings, { rows, columns, moveX, moveY }) =>
    createKnightGraph(rows, columns, settings, [
      [moveX, moveY],
      [moveY, moveX],
    ]),
  petersen: (settings) => createGeneralizedPetersenGraph(5, 2, settings),
  house: createHouseGraph,
  butterfly: createButterflyGraph,
  claw: (settings) => createStarGraph(3, settings),
  diamond: createDiamondGraph,
  paw: createPawGraph,
  bull: createBullGraph,
  gem: createGemGraph,
  fan: (settings, { path }) => createFanGraph(path, settings),
  friendship: (settings, { triangles }) =>
    createFriendshipGraph(triangles, settings),
  turan: (settings, { nodes, parts }) =>
    createCompleteMultipartiteGraph(turanPartSizes(nodes, parts), settings),
  hypercube: (settings, { dimension }) =>
    createHypercubeGraph(dimension, settings),
  houseX: createHouseXGraph,
  tetrahedral: (settings) => createCompleteGraph(4, settings),
  octahedral: createOctahedralGraph,
  icosahedral: createIcosahedralGraph,
  heawood: createHeawoodGraph,
  caterpillar: (settings, { spine }) => createCaterpillarGraph(spine, settings),
  chordal: createChordalGraph,
  interval: createIntervalGraph,
  split: createSplitGraph,
  cograph: createCographGraph,
  threshold: createThresholdGraph,
  line: createLineGraph,
  permutation: createPermutationGraph,
  comparability: createComparabilityGraph,
  chain: createChainGraph,
  distanceHereditary: createDistanceHereditaryGraph,
  planar: createPlanarGraph,
  outerplanar: createOuterplanarGraph,
  block: createBlockGraph,
  cactus: createCactusGraph,
  seriesParallel: createSeriesParallelGraph,
  partialKTree: createPartialKTreeGraph,
  circle: createCircleGraph,
  circularArc: createCircularArcGraph,
  unitDisk: createUnitDiskGraph,
  mycielski: (settings) => createMycielskiGraph(4, settings),
  kneser: (settings) => createSubsetGraph(6, 0, settings),
  johnson: (settings) => createSubsetGraph(5, 1, settings),
  paley: createPaleyGraph,
  generalizedPetersen: (settings, { outerNodes, step }) =>
    createGeneralizedPetersenGraph(outerNodes, step, settings),
  clebsch: createClebschGraph,
  dag: createDagGraph,
  sccDemo: createSccDemoGraph,
  flowNetwork: createFlowNetworkGraph,
  weighted: createWeightedGraph,
  barbell: createBarbellGraph,
  mobiusLadder: createMobiusLadderGraph,
  grotzsch: (settings) => createMycielskiGraph(5, settings),
  moserSpindle: createMoserSpindleGraph,
  dodecahedral: createDodecahedralGraph,
  randomTree: (settings, { nodes, seed }) =>
    createRandomTreeGraph(nodes, seed, settings),
  randomDag: (settings, { nodes, edges, seed }) =>
    createRandomDagGraph(nodes, edges, seed, settings),
  randomConnected: (settings, { nodes, edges, seed }) =>
    createRandomConnectedGraph(nodes, edges, seed, settings),
} satisfies Record<string, SampleGraphFactory>;

export const sampleGraphKinds = Object.keys(
  sampleGraphFactories,
) as SampleGraphKind[];

export function createSampleGraph(
  kind: SampleGraphKind,
  settings: Partial<GraphSettings> = {},
  values: Readonly<Record<string, number>> = normalizeSampleParameters(kind),
): GraphModel {
  const model = sampleGraphFactories[kind](settings, values);
  return applyPreferredSampleLayout(kind, model, values);
}

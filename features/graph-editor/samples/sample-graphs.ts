import {
  withNodePositions,
  gridPositions,
  createGridGraph,
} from "./basic-samples";
import { orderedNodeIds } from "../core/graph/graph-analysis";
import type { GraphModel, GraphSettings } from "../core/graph/model";
import { algorithmicSampleFactories } from "./algorithmic-samples";
import { normalizeSampleParameters } from "./sample-parameters";
import { applyPreferredSampleLayout } from "./sample-layout";
import {
  doubleCirclePositions,
  multipartitePositions,
  fanPositions,
  friendshipPositions,
  hypercubePositions,
  caterpillarPositions,
} from "./positions/standard";
import {
  createEdgelessGraph,
  createBipartiteGraph,
  createCompleteMultipartiteGraph,
  createKnightGraph,
  createWheelGraph,
  createLadderGraph,
  createFanGraph,
  createFriendshipGraph,
  turanPartSizes,
  createSizedSampleGraphModel,
} from "./generators/standard";
import {
  createDisconnectedGraph,
  createHouseGraph,
  createButterflyGraph,
  createClawGraph,
  createDiamondGraph,
  createPawGraph,
  createBullGraph,
  createGemGraph,
  createHouseXGraph,
  createCaterpillarGraph,
  createBarbellGraph,
} from "./generators/small";
import {
  createCubeGraph,
  createPrismGraph,
  createPetersenGraph,
  createTetrahedralGraph,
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
  createHypercubeGraph,
  createMycielskiGraph,
  createKneserGraph,
  createJohnsonGraph,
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

type SampleGraphFactory = (settings: Partial<GraphSettings>) => GraphModel;
export type SampleGraphKind = keyof typeof sampleGraphFactories;

const sampleGraphFactories = {
  ...algorithmicSampleFactories,
  path: null,
  cycle: null,
  edgeless: null,
  star: null,
  tree: null,
  complete: null,
  bipartite: null,
  multipartite: (settings) =>
    createCompleteMultipartiteGraph([1, 2, 3], settings),
  grid: null,
  disconnected: createDisconnectedGraph,
  wheel: null,
  ladder: null,
  cube: createCubeGraph,
  prism: createPrismGraph,
  crown: null,
  knight: null,
  petersen: createPetersenGraph,
  house: createHouseGraph,
  butterfly: createButterflyGraph,
  claw: createClawGraph,
  diamond: createDiamondGraph,
  paw: createPawGraph,
  bull: createBullGraph,
  gem: createGemGraph,
  fan: null,
  friendship: null,
  turan: null,
  hypercube: null,
  houseX: createHouseXGraph,
  tetrahedral: createTetrahedralGraph,
  octahedral: createOctahedralGraph,
  icosahedral: createIcosahedralGraph,
  heawood: createHeawoodGraph,
  caterpillar: null,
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
  kneser: (settings) => createKneserGraph(6, 2, settings),
  johnson: createJohnsonGraph,
  paley: createPaleyGraph,
  generalizedPetersen: null,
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
  randomTree: null,
  randomDag: null,
  randomConnected: null,
} satisfies Record<string, SampleGraphFactory | null>;

export const sampleGraphKinds = Object.keys(
  sampleGraphFactories,
) as SampleGraphKind[];

export function createSampleGraph(
  kind: SampleGraphKind,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  const factory = sampleGraphFactories[kind];
  if (!factory)
    return createParameterizedSampleGraph(
      kind,
      normalizeSampleParameters(kind),
      settings,
    );
  return applyPreferredSampleLayout(kind, factory(settings));
}

export function createParameterizedSampleGraph(
  kind: SampleGraphKind,
  values: Readonly<Record<string, number>>,
  settings: Partial<GraphSettings> = {},
): GraphModel {
  switch (kind) {
    case "path":
    case "cycle":
    case "complete":
    case "star":
    case "tree":
    case "crown":
      return applyPreferredSampleLayout(
        kind,
        createSizedSampleGraphModel(kind, values.nodes, settings),
      );
    case "edgeless": {
      const model = createEdgelessGraph(values.nodes, settings);
      return withNodePositions(model, gridPositions(orderedNodeIds(model)));
    }
    case "grid": {
      const model = createGridGraph(values.rows, values.columns, settings);
      return withNodePositions(
        model,
        gridPositions(orderedNodeIds(model), values.columns),
      );
    }
    case "bipartite": {
      const model = createBipartiteGraph(values.left, values.right, settings);
      return applyPreferredSampleLayout(kind, model);
    }
    case "knight": {
      const model = createKnightGraph(values.rows, values.columns, settings, [
        [values.moveX, values.moveY],
        [values.moveY, values.moveX],
      ]);
      return withNodePositions(
        model,
        gridPositions(orderedNodeIds(model), values.columns),
      );
    }
    case "ladder":
      return createLadderGraph(values.rungs, settings);
    case "wheel":
      return createWheelGraph(values.rim, settings);
    case "fan": {
      const model = createFanGraph(values.path, settings);
      return withNodePositions(model, fanPositions(orderedNodeIds(model)));
    }
    case "friendship": {
      const model = createFriendshipGraph(values.triangles, settings);
      return withNodePositions(
        model,
        friendshipPositions(orderedNodeIds(model), values.triangles),
      );
    }
    case "caterpillar": {
      const model = createCaterpillarGraph(values.spine, settings);
      return withNodePositions(
        model,
        caterpillarPositions(orderedNodeIds(model), values.spine),
      );
    }
    case "hypercube": {
      const model = createHypercubeGraph(values.dimension, settings);
      return withNodePositions(
        model,
        hypercubePositions(orderedNodeIds(model), values.dimension),
      );
    }
    case "turan": {
      const partSizes = turanPartSizes(values.nodes, values.parts);
      const model = createCompleteMultipartiteGraph(partSizes, settings);
      return withNodePositions(
        model,
        multipartitePositions(orderedNodeIds(model), partSizes),
      );
    }
    case "generalizedPetersen": {
      const model = createGeneralizedPetersenGraph(
        values.outerNodes,
        values.step,
        settings,
      );
      const radius = Math.max(210, values.outerNodes * 24);
      return withNodePositions(
        model,
        doubleCirclePositions(
          model.nodes
            .filter((node) => node.id.startsWith("o"))
            .map((node) => node.id),
          model.nodes
            .filter((node) => node.id.startsWith("i"))
            .map((node) => node.id),
          radius,
          radius / 2,
        ),
      );
    }
    case "randomTree":
      return createRandomTreeGraph(values.nodes, values.seed, settings);
    case "randomDag":
      return createRandomDagGraph(
        values.nodes,
        values.edges,
        values.seed,
        settings,
      );
    case "randomConnected":
      return createRandomConnectedGraph(
        values.nodes,
        values.edges,
        values.seed,
        settings,
      );
    default:
      return applyPreferredSampleLayout(
        kind,
        sampleGraphFactories[kind](settings),
      );
  }
}

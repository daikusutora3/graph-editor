import { getNodeByOrder } from "@/features/graph-editor/core/graph/selectors";
import {
  createSampleGraph,
  sampleGraphKinds,
} from "@/features/graph-editor/samples/sample-graphs";
import { sampleGraphGroups } from "@/features/graph-editor/samples/registry";
import { createSampleSearch } from "@/features/graph-editor/samples/sample-search";
import { sampleExpectations } from "@/tests/fixtures/sample-expectations";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import {
  connectedComponents,
  isBipartite,
  isDirectedAcyclic,
} from "@/features/graph-editor/core/graph/graph-analysis";
import { createVerification } from "../assertions";
import { createDefaultSample } from "@/tests/fixtures/sample-graph-helper";
import {
  verifyModelIntegrity,
  countBridges,
  hasNumericWeights,
  isRegular,
  isTriangleFree,
  chromaticNumber,
} from "@/tests/fixtures/sample-topology";

const { fail, finish } = createVerification("Sample catalog");

const definitionKinds = sampleGraphGroups.flatMap((group) =>
  group.samples.map((sample) => sample.kind),
);
const definitionKindSet = new Set(definitionKinds);

let indexed = 0;
const search = createSampleSearch((group) => {
  indexed++;
  return [group];
});
if (search("   ", "all") !== sampleGraphGroups || indexed)
  fail("the unfiltered gallery does not build search strings");
for (const group of sampleGraphGroups) {
  const results = search(group.key, group.key);
  if (
    results.length !== 1 ||
    results[0].samples.some(
      (sample, index) => sample !== group.samples[index],
    ) ||
    results[0].samples.length !== group.samples.length
  )
    fail("category matches preserve sample order and card identities");
}
search("not-in-the-catalog", "all");
if (indexed !== definitionKinds.length)
  fail("the search index reads translations once per sample across filters");

if (definitionKindSet.size !== definitionKinds.length) {
  fail("sample definitions contain duplicate kinds");
}

for (const kind of sampleGraphKinds) {
  if (!definitionKindSet.has(kind)) {
    fail(`definition registry is missing sample kind: ${kind}`);
  }
}

for (const kind of definitionKinds) {
  if (!sampleGraphKinds.includes(kind)) {
    fail(`definition registry contains unknown sample kind: ${kind}`);
  }
}
for (const kind of sampleGraphKinds) {
  const model = createDefaultSample(kind);
  verifyModelIntegrity(kind, model, fail);

  const expectation = sampleExpectations[kind];
  if (!expectation) continue;

  if (
    expectation.nodeCount != null &&
    model.nodes.length !== expectation.nodeCount
  ) {
    fail(
      `${kind}: expected ${expectation.nodeCount} nodes, got ${model.nodes.length}`,
    );
  }

  if (
    expectation.edgeCount != null &&
    model.edges.length !== expectation.edgeCount
  ) {
    fail(
      `${kind}: expected ${expectation.edgeCount} edges, got ${model.edges.length}`,
    );
  }

  if (
    expectation.connected != null &&
    connectedComponents(model).length <= 1 !== expectation.connected
  ) {
    fail(`${kind}: connected expectation failed`);
  }

  if (
    expectation.bipartite != null &&
    isBipartite(model) !== expectation.bipartite
  ) {
    fail(`${kind}: bipartite expectation failed`);
  }

  if (
    expectation.directed != null &&
    model.settings.directed !== expectation.directed
  ) {
    fail(`${kind}: directed expectation failed`);
  }

  if (
    expectation.weighted != null &&
    model.settings.weighted !== expectation.weighted
  ) {
    fail(`${kind}: weighted expectation failed`);
  }

  if (expectation.numericWeights && !hasNumericWeights(model)) {
    fail(`${kind}: numeric weight expectation failed`);
  }

  if (
    expectation.acyclic != null &&
    isDirectedAcyclic(model) !== expectation.acyclic
  ) {
    fail(`${kind}: acyclic expectation failed`);
  }

  if (
    expectation.regularDegree != null &&
    !isRegular(model, expectation.regularDegree)
  ) {
    fail(`${kind}: regular degree expectation failed`);
  }

  if (
    expectation.bridgeCount != null &&
    countBridges(model) !== expectation.bridgeCount
  ) {
    fail(
      `${kind}: expected ${expectation.bridgeCount} bridges, got ${countBridges(model)}`,
    );
  }

  if (
    expectation.triangleFree != null &&
    isTriangleFree(model) !== expectation.triangleFree
  ) {
    fail(`${kind}: triangle-free expectation failed`);
  }

  if (
    expectation.chromaticNumber != null &&
    chromaticNumber(model) !== expectation.chromaticNumber
  ) {
    fail(
      `${kind}: chromatic number expectation failed; expected ${expectation.chromaticNumber}`,
    );
  }

  if (expectation.fixedLabels) {
    const labels = orderedLabels(model);
    if (labels.join("\u0000") !== expectation.fixedLabels.join("\u0000")) {
      fail(
        `${kind}: fixed labels expectation failed; got ${labels.join(", ")}`,
      );
    }
  }

  if (
    expectation.labelPattern &&
    !orderedLabels(model).every((label) =>
      expectation.labelPattern?.test(label),
    )
  ) {
    fail(`${kind}: label pattern expectation failed`);
  }

  if (expectation.sameLabelsForIndexBase) {
    const zeroBaseLabels = orderedLabels(model);
    const oneBaseLabels = orderedLabels(
      createSampleGraph(kind, {
        directed: false,
        weighted: false,
        indexBase: 1,
      }),
    );

    if (zeroBaseLabels.join("\u0000") !== oneBaseLabels.join("\u0000")) {
      fail(`${kind}: labels should not depend on indexBase`);
    }
  }
}

function orderedLabels(model: GraphModel): string[] {
  return getNodeByOrder(model).map((node) => node.label);
}

finish(`Sample verification passed (${sampleGraphKinds.length} kinds)`);

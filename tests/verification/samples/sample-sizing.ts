import { createSampleGraph } from "@/features/graph-editor/samples/sample-graphs";
import {
  createConfiguredSampleGraph,
  nodesByOrder,
} from "@/tests/fixtures/sample-graph-helper";
import { isBipartite } from "@/features/graph-editor/core/graph/graph-analysis";
import { createVerification } from "../assertions";
import {
  verifyModelIntegrity,
  isRegular,
} from "@/tests/fixtures/sample-topology";

const { fail, finish } = createVerification("Sample sizing");

verifySizedSampleGraphs();

function verifySizedSampleGraphs() {
  const largeTree = createConfiguredSampleGraph(
    "tree",
    { nodes: 127 },
    { indexBase: 0 },
  );
  if (largeTree.nodes.length !== 127) {
    fail("tree: typed node counts above 64 must not silently create 64 nodes");
  }

  for (const kind of [
    "path",
    "cycle",
    "complete",
    "star",
    "tree",
    "crown",
  ] as const) {
    const model = createConfiguredSampleGraph(
      kind,
      { nodes: 11 },
      {
        directed: false,
        weighted: false,
        indexBase: 0,
      },
    );

    verifyModelIntegrity(`${kind} sized`, model, fail);

    const expectedNodes = kind === "crown" ? 12 : 11;
    if (model.nodes.length !== expectedNodes) {
      fail(`${kind}: sized sample should create ${expectedNodes} nodes`);
    }
  }

  for (const requestedCount of [0, 1, 2]) {
    const cycle = createConfiguredSampleGraph(
      "cycle",
      { nodes: requestedCount },
      {
        directed: false,
      },
    );
    verifyModelIntegrity(`cycle requested ${requestedCount}`, cycle, fail);
    if (
      cycle.nodes.length !== 3 ||
      cycle.edges.length !== 3 ||
      !isRegular(cycle, 2)
    ) {
      fail(
        "cycle: undersized requests should create a simple three-node cycle",
      );
    }
  }

  for (const requestedCount of [0, 1, 3, 11, 999999]) {
    const crown = createConfiguredSampleGraph(
      "crown",
      { nodes: requestedCount },
      {
        directed: false,
      },
    );
    const partSize = crown.nodes.length / 2;
    const left = crown.nodes.filter((node) => node.id.startsWith("l"));
    const right = crown.nodes.filter((node) => node.id.startsWith("r"));
    verifyModelIntegrity(`crown requested ${requestedCount}`, crown, fail);
    if (
      crown.nodes.length < 4 ||
      !Number.isInteger(partSize) ||
      left.length !== partSize ||
      right.length !== partSize ||
      crown.edges.length !== partSize * (partSize - 1) ||
      !isRegular(crown, partSize - 1) ||
      !isBipartite(crown) ||
      crown.edges.length > 5000
    ) {
      fail(
        "crown: every request should preserve equal regular bipartite parts",
      );
    }
  }

  for (const kind of ["weighted", "flowNetwork"] as const) {
    for (const weightKind of ["none", "string"] as const) {
      const model = createSampleGraph(kind, { weighted: false, weightKind });
      if (
        !model.settings.weighted ||
        model.settings.weightKind !== "number" ||
        !model.edges.every(
          (edge) =>
            edge.weight != null &&
            edge.weight.trim() !== "" &&
            Number.isFinite(Number(edge.weight)),
        )
      ) {
        fail(
          `${kind}: numeric sample weights should override incoming weight kind ${weightKind}`,
        );
      }
    }
  }

  const complete = createConfiguredSampleGraph(
    "complete",
    { nodes: 7 },
    { indexBase: 0 },
  );
  if (complete.edges.length !== 21) {
    fail("complete: sized sample should create K7");
  }

  const star = createConfiguredSampleGraph(
    "star",
    { nodes: 7 },
    { indexBase: 0 },
  );
  if (star.edges.length !== 6) {
    fail("star: sized sample node count should include the center");
  }

  const customGrid = createConfiguredSampleGraph(
    "grid",
    { columns: 5, rows: 3 },
    { indexBase: 0 },
  );
  if (customGrid.nodes.length !== 15 || customGrid.edges.length !== 22) {
    fail("grid: sized sample should support explicit rows and columns");
  }

  const customKnight = createConfiguredSampleGraph(
    "knight",
    { columns: 5, moveX: 1, moveY: 3, rows: 4 },
    { indexBase: 0 },
  );
  if (customKnight.nodes.length !== 20 || customKnight.edges.length !== 20) {
    fail("knight: sample should support custom moves");
  }

  const arbitraryKnight = createConfiguredSampleGraph(
    "knight",
    { columns: 8, moveX: 3, moveY: 4, rows: 8 },
    { indexBase: 0 },
  );
  const knightIds = nodesByOrder(arbitraryKnight).map((node) => node.id);
  const firstKnightTargets = new Set(
    arbitraryKnight.edges
      .filter((edge) => edge.source === knightIds[0])
      .map((edge) => edge.target),
  );
  if (
    arbitraryKnight.nodes.length !== 64 ||
    !firstKnightTargets.has(knightIds[3 * 8 + 4]) ||
    !firstKnightTargets.has(knightIds[4 * 8 + 3])
  ) {
    fail("knight: sized sample should support an arbitrary (3,4) move");
  }

  const unevenBipartite = createConfiguredSampleGraph(
    "bipartite",
    { left: 3, right: 5 },
    { indexBase: 0 },
  );
  if (
    unevenBipartite.nodes.length !== 8 ||
    unevenBipartite.edges.length !== 15
  ) {
    fail("bipartite: sized sample should support two partition sizes");
  }

  const tooSmall = createConfiguredSampleGraph(
    "path",
    { nodes: 0 },
    { indexBase: 0 },
  );
  if (tooSmall.nodes.length !== 1) {
    fail("sized sample node count should clamp values below the minimum");
  }

  const maxPathNodes = 1000;
  const tooLarge = createConfiguredSampleGraph(
    "path",
    { nodes: maxPathNodes + 1 },
    {
      indexBase: 0,
    },
  );
  if (tooLarge.nodes.length !== maxPathNodes) {
    fail("sized sample node count should clamp values above the maximum");
  }

  const completeMaxNodes = 100;
  const completeTooLarge = createConfiguredSampleGraph(
    "complete",
    { nodes: completeMaxNodes + 1 },
    { indexBase: 0 },
  );
  if (completeTooLarge.nodes.length !== completeMaxNodes) {
    fail("dense sized samples should keep edge counts under the maximum");
  }

  const invalid = createConfiguredSampleGraph(
    "path",
    { nodes: Number.NaN },
    { indexBase: 0 },
  );
  if (invalid.nodes.length !== 6) {
    fail("sized sample node count should fall back when input is not finite");
  }
}

finish();

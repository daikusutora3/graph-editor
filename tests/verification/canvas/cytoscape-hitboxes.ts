import { createEdgeHitboxPath } from "@/features/graph-editor/canvas/edge-hitbox-geometry";
import {
  createEdgeLabelHitboxSnapshot,
  createNodeHitboxSnapshot,
} from "@/features/graph-editor/adapters/cytoscape/hitbox-reconciliation";
import {
  type EdgeLabelHitbox,
  type NodeHitbox,
  readEdgeLabelHitboxes,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-hitboxes";
import { createVerification } from "../assertions";
import type { Core } from "cytoscape";
import { graphFixture } from "../../fixtures/cytoscape-elements";

const { expect, finish } = createVerification("Cytoscape hitboxes");

verifyEdgeHitboxPaths();

verifyHitboxReconciliation();
verifySharedEndpointSnapshots();

function verifySharedEndpointSnapshots() {
  let sourceX = 0;
  let sourceWidth = 48;
  let zoom = 1;
  const reads = new Map<string, number>();
  const record = (key: string) => reads.set(key, (reads.get(key) ?? 0) + 1);
  const node = (id: string, x: number) => ({
    id: () => id,
    renderedPosition: () => {
      record(`${id}:position`);
      return { x: id === "a" ? sourceX : x, y: 0 };
    },
    renderedOuterWidth: () => {
      record(`${id}:width`);
      return id === "a" ? sourceWidth : 48;
    },
    renderedOuterHeight: () => {
      record(`${id}:height`);
      return 48;
    },
  });
  const a = node("a", 0);
  const b = node("b", 100);
  const edge = (id: string) => ({
    id: () => id,
    source: () => a,
    target: () => b,
    renderedMidpoint: () => ({ x: 50, y: 0 }),
    renderedBoundingBox: () => ({
      x1: 45,
      y1: -13,
      x2: 55,
      y2: 13,
      w: 10,
      h: 26,
    }),
    data: (key: string) => {
      if (key === "controlPointDistances") return [10];
      if (key === "controlPointWeights") return [0.5];
      return undefined;
    },
  });
  const cy = {
    zoom: () => zoom,
    edges: () => [edge("ab"), edge("ab2")],
  } as unknown as Core;
  const graph = graphFixture();
  graph.edges.push({ id: "ab2", source: "a", target: "b" });
  const first = readEdgeLabelHitboxes(cy, graph);
  expect(
    first.length === 2 && [...reads.values()].every((count) => count === 1),
    "shared endpoints should read each node's rendered geometry once per snapshot",
  );
  expect(
    first.every(
      (hitbox) => hitbox.sourceLabel === "A" && hitbox.targetLabel === "B",
    ),
    "edge targets carry the labels of both ends for their accessible names",
  );
  sourceX = 12;
  sourceWidth = 96;
  zoom = 2;
  const second = readEdgeLabelHitboxes(cy, graph);
  expect(
    second.every(
      (hitbox) =>
        hitbox.sourceX === 12 &&
        hitbox.sourceWidth === 96 &&
        hitbox.controlPointDistancesPx?.[0] === 20,
    ),
    "new snapshots must reflect moved, resized and zoomed endpoints",
  );
  expect(
    [...reads.values()].every((count) => count === 2),
    "endpoint geometry must be refreshed on every snapshot",
  );
}

function verifyHitboxReconciliation() {
  const node: NodeHitbox = {
    id: "a",
    label: "A",
    x: 0,
    y: 0,
    width: 50,
    height: 50,
  };
  const secondNode: NodeHitbox = { ...node, id: "b" };
  const nodeSnapshot = createNodeHitboxSnapshot();
  const nodes = nodeSnapshot.reset([node, secondNode]);
  expect(
    nodeSnapshot.reset(nodes.map((item) => ({ ...item }))) === nodes,
    "unchanged hitboxes should retain their array reference",
  );
  const movedNode = { ...node, x: 10 };
  const moved = nodeSnapshot.reset([movedNode, { ...secondNode }]);
  expect(
    moved !== nodes && moved[0] === movedNode && moved[1] === secondNode,
    "moving one node should preserve every other node reference",
  );
  for (const size of ["width", "height"] as const) {
    const resized = { ...node, [size]: 75 };
    nodeSnapshot.reset(nodes);
    expect(
      nodeSnapshot.reset([resized, { ...secondNode }])[0] === resized,
      `a new ${size} should replace the hitbox`,
    );
  }
  nodeSnapshot.reset(nodes);
  const reordered = nodeSnapshot.reset([{ ...secondNode }, { ...node }]);
  expect(
    reordered[0] === secondNode && reordered[1] === node,
    "reordering hitboxes should retain references by ID",
  );
  const patched = nodeSnapshot.replace([movedNode]);
  expect(
    patched[0] === secondNode &&
      patched[1] === movedNode &&
      reordered[1] === node,
    "a partial update follows the new order without mutating the previous snapshot",
  );
  expect(
    nodeSnapshot.reset([{ ...secondNode }])[0] === secondNode,
    "deleting a hitbox should retain the surviving reference",
  );
  const edge: EdgeLabelHitbox = {
    id: "ab",
    isLoop: false,
    label: "",
    sourceLabel: "A",
    targetLabel: "B",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 100,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 50,
    y: 50,
    bowPx: 0,
    controlPointDistancesPx: [0],
    controlPointWeights: [0.5],
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
    loopStepSizePx: 40,
    loopPoints: [{ x: 1, y: 2 }],
  };
  const secondEdge = { ...edge, id: "ba" };
  const edgeSnapshot = createEdgeLabelHitboxSnapshot();
  const edges = edgeSnapshot.reset([edge, secondEdge]);
  expect(
    edgeSnapshot.reset(
      edges.map((item) => ({
        ...item,
        controlPointDistancesPx: [...item.controlPointDistancesPx!],
        controlPointWeights: [...item.controlPointWeights!],
        loopPoints: item.loopPoints?.map((point) => ({ ...point })),
      })),
    ) === edges,
    "equal numeric geometry arrays should retain existing hitbox references",
  );
  for (const update of [
    { isLoop: true },
    { label: "new" },
    { sourceLabel: "new" },
    { targetLabel: "new" },
    { sourceX: 1 },
    { sourceY: 1 },
    { targetX: 101 },
    { targetY: 101 },
    { sourceWidth: 49 },
    { targetWidth: 49 },
    { nodeHeight: 49 },
    { x: 51 },
    { y: 51 },
    { bowPx: 1 },
    { loopDirectionDeg: 45 },
    { loopSweepDeg: 90 },
    { loopStepSizePx: 80 },
    { loopPoints: [{ x: 2, y: 2 }] },
    { loopPoints: undefined },
    { controlPointDistancesPx: [1] },
    { controlPointWeights: [0.6] },
    { controlPointWeights: undefined },
  ] satisfies Partial<EdgeLabelHitbox>[]) {
    const changedEdge = { ...edge, ...update };
    edgeSnapshot.reset(edges);
    const reconciled = edgeSnapshot.reset([changedEdge, { ...secondEdge }]);
    expect(
      reconciled[0] === changedEdge && reconciled[1] === secondEdge,
      `changing ${Object.keys(update)[0]} should update that edge only`,
    );
  }
}

function verifyEdgeHitboxPaths() {
  const curvedPath = createEdgeHitboxPath({
    id: "curved",
    isLoop: false,
    label: "",
    sourceLabel: "",
    targetLabel: "",
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 0,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 50,
    y: 20,
    bowPx: 32,
    controlPointDistancesPx: [32, 48],
    controlPointWeights: [0.3, 0.7],
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
  });

  expect(
    curvedPath.match(/Q/g)?.length === 2,
    "curved edge hitboxes should follow every quadratic segment",
  );

  const loopPath = createEdgeHitboxPath({
    id: "loop",
    isLoop: true,
    label: "",
    sourceLabel: "",
    targetLabel: "",
    sourceX: 20,
    sourceY: 20,
    targetX: 20,
    targetY: 20,
    sourceWidth: 48,
    targetWidth: 48,
    nodeHeight: 48,
    x: 40,
    y: 0,
    bowPx: 0,
    loopDirectionDeg: -45,
    loopSweepDeg: 70,
  });

  const loopCoordinates = loopPath.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  expect(
    loopPath.includes("C") &&
      loopCoordinates[2] < 20 &&
      loopCoordinates[3] < 20 &&
      loopCoordinates[4] < 20 &&
      loopCoordinates[5] < 20,
    "loop edge hitboxes should follow Cytoscape's upper-left direction",
  );
}

finish();

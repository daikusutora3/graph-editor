import { getNodeByOrder } from "@/features/graph-editor/core/graph/selectors";
import {
  sampleGraphKinds,
  type SampleGraphKind,
} from "@/features/graph-editor/samples/sample-graphs";
import { fixedSamplePoints } from "@/features/graph-editor/samples/positions/fixed";
import { sampleExpectations } from "@/tests/fixtures/sample-expectations";
import type {
  GraphModel,
  GraphNode,
} from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import { createDefaultSample } from "@/tests/fixtures/sample-graph-helper";

const { fail, finish } = createVerification("Sample geometry");

const models = new Map<SampleGraphKind, GraphModel>();
for (const kind of sampleGraphKinds) {
  const model = createDefaultSample(kind);
  models.set(kind, model);

  const fixed = fixedSamplePoints[kind];
  if (fixed) {
    const nodes = getNodeByOrder(model);
    if (
      fixed.length !== nodes.length ||
      nodes.some((node, i) => fixed[i]?.x !== node.x || fixed[i]?.y !== node.y)
    )
      fail(
        `${kind} should position every node at its fixed coordinates in node order`,
      );
  }

  const expectation = sampleExpectations[kind];
  if (!expectation) continue;

  const segments = sampleSegments(model);
  if (expectation.noCrossings) {
    const crossings = crossingPairs(segments).length;
    if (crossings !== 0) {
      fail(
        `${kind}: expected a crossing-free straight-line layout, got ${crossings} crossings`,
      );
    }
  }

  if (
    expectation.noEdgeNodeOverlaps &&
    segments.some((edge) =>
      otherNodeDistances(model.nodes, edge, "interior").some(
        (distance) => distance <= 1.5,
      ),
    )
  ) {
    fail(`${kind}: expected no edge to pass through another node`);
  }

  if (expectation.unitEdgeLength && !hasNearlyEqualEdgeLengths(segments, 2)) {
    fail(`${kind}: expected nearly equal edge lengths`);
  }
}

verifyNamedSampleGeometry(models);
verifyPlatonicEmbeddings(models);

function verifyNamedSampleGeometry(
  sampleModels: Map<SampleGraphKind, GraphModel>,
) {
  const houseX = sampleModels.get("houseX");
  if (houseX) {
    const nodes = getNodeByOrder(houseX);

    if (!(
      nodes[4].y < nodes[2].y &&
      nodes[4].y < nodes[3].y &&
      nodes[2].y < nodes[0].y &&
      nodes[3].y < nodes[1].y &&
      nodes[0].x < nodes[1].x &&
      nodes[3].x < nodes[2].x
    )) {
      fail("houseX sample should keep a recognizable house layout");
    }
  }

  const octahedral = sampleModels.get("octahedral");
  if (octahedral) {
    const nodes = getNodeByOrder(octahedral);

    if (!hasRotationalSymmetry(nodes, 120, 2)) {
      fail("octahedral sample should keep its rotationally balanced layout");
    }
    const mirrorById = new Map(
      nodes.map((node) => [
        node.id,
        nodes.find(
          (candidate) => candidate.x === -node.x && candidate.y === node.y,
        )?.id,
      ]),
    );
    const edgeKeys = new Set(
      octahedral.edges.map((edge) =>
        [edge.source, edge.target].sort().join("-"),
      ),
    );
    if (
      [...mirrorById.values()].some((id) => !id) ||
      octahedral.edges.some(
        (edge) =>
          !edgeKeys.has(
            [mirrorById.get(edge.source), mirrorById.get(edge.target)]
              .sort()
              .join("-"),
          ),
      )
    ) {
      fail("octahedral sample should mirror both vertices and edges");
    }
  }
}

function hasRotationalSymmetry(
  nodes: { x: number; y: number }[],
  degrees: number,
  tolerance: number,
) {
  const center = nodes.reduce(
    (sum, node) => ({
      x: sum.x + node.x / nodes.length,
      y: sum.y + node.y / nodes.length,
    }),
    { x: 0, y: 0 },
  );
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return nodes.every((node) => {
    const dx = node.x - center.x;
    const dy = node.y - center.y;
    const rotated = {
      x: center.x + dx * cos - dy * sin,
      y: center.y + dx * sin + dy * cos,
    };

    return nodes.some(
      (candidate) =>
        Math.hypot(candidate.x - rotated.x, candidate.y - rotated.y) <=
        tolerance,
    );
  });
}

type Segment = { id: string; source: GraphNode; target: GraphNode };

function sampleSegments(model: GraphModel): Segment[] {
  const nodes = new Map(model.nodes.map((node) => [node.id, node]));
  return model.edges.map(({ id, source, target }) => ({
    id,
    source: nodes.get(source)!,
    target: nodes.get(target)!,
  }));
}

function hasNearlyEqualEdgeLengths(segments: Segment[], tolerance: number) {
  const lengths = segments.map(({ source, target }) =>
    Math.hypot(source.x - target.x, source.y - target.y),
  );
  return lengths.every(
    (length) =>
      Number.isFinite(length) && Math.abs(length - lengths[0]) <= tolerance,
  );
}

function orientation(a: GraphNode, b: GraphNode, c: GraphNode) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function crossingPairs(segments: Segment[], tolerance = 0) {
  const crossings: [string, string][] = [];
  for (const [i, first] of segments.entries()) {
    const { source: a, target: b } = first;
    for (let j = i + 1; j < segments.length; j++) {
      const { source: c, target: d, id } = segments[j]!;
      if (a === c || a === d || b === c || b === d) continue;
      if (
        orientation(a, b, c) * orientation(a, b, d) < -tolerance &&
        orientation(c, d, a) * orientation(c, d, b) < -tolerance
      )
        crossings.push([first.id, id]);
    }
  }
  return crossings;
}

function* otherNodeDistances(
  nodes: GraphNode[],
  { source, target }: Segment,
  part: "interior" | "whole",
) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const squared = dx * dx + dy * dy;
  for (const node of nodes) {
    if (node === source || node === target) continue;
    const x = node.x - source.x;
    const y = node.y - source.y;
    if (squared === 0) {
      yield Math.hypot(x, y);
      continue;
    }
    const projection = (x * dx + y * dy) / squared;
    if (part === "interior" && (projection <= 0 || projection >= 1)) continue;
    const t = Math.max(0, Math.min(1, projection));
    yield Math.hypot(x - t * dx, y - t * dy);
  }
}

function verifyPlatonicEmbeddings(
  sampleModels: Map<SampleGraphKind, GraphModel>,
) {
  for (const [kind, degrees] of [
    ["tetrahedral", 120],
    ["cube", 90],
    ["octahedral", 120],
    ["dodecahedral", 72],
    ["icosahedral", 120],
  ] as const) {
    const model = sampleModels.get(kind)!;
    const nodes = getNodeByOrder(model);
    const edgeKeys = new Set(
      model.edges.map((e) => [e.source, e.target].sort().join("|")),
    );
    const angle = (degrees * Math.PI) / 180;
    for (const transform of [
      (p: { x: number; y: number }) => ({
        x: p.x * Math.cos(angle) - p.y * Math.sin(angle),
        y: p.x * Math.sin(angle) + p.y * Math.cos(angle),
      }),
      (p: { x: number; y: number }) => ({ x: -p.x, y: p.y }),
    ]) {
      const ids = new Map(
        nodes.map((node) => {
          const p = transform(node);
          return [
            node.id,
            nodes.find((n) => Math.hypot(n.x - p.x, n.y - p.y) < 2)?.id,
          ];
        }),
      );
      if (
        [...ids.values()].some((id) => !id) ||
        model.edges.some(
          (e) =>
            !edgeKeys.has(
              [ids.get(e.source), ids.get(e.target)].sort().join("|"),
            ),
        )
      ) {
        fail(
          `${kind}: rotation/reflection must preserve vertices and adjacency`,
        );
      }
    }
    const segments = sampleSegments(model);
    for (const [a, b] of crossingPairs(segments, 0.001)) {
      fail(`${kind}: nonincident straight edges ${a}/${b} cross`);
    }
    for (const edge of segments) {
      for (const distance of otherNodeDistances(nodes, edge, "whole")) {
        if (distance < 30 - 0.001)
          fail(`${kind}: an edge intrudes into another vertex`);
      }
    }
    if (kind === "cube") {
      const outer = nodes.slice(0, 4);
      const width =
        Math.max(...outer.map((n) => n.x)) - Math.min(...outer.map((n) => n.x));
      const height =
        Math.max(...outer.map((n) => n.y)) - Math.min(...outer.map((n) => n.y));
      if (Math.abs(width - height) > 0.001)
        fail("cube: outer face must remain square");
    }
  }
}

finish();

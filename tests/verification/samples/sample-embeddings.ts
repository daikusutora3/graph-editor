import {
  sampleGraphKinds,
  type SampleGraphKind,
} from "@/features/graph-editor/samples/sample-graphs";
import { fixedSamplePoints } from "@/features/graph-editor/samples/positions/fixed";
import { sampleExpectations } from "@/tests/fixtures/sample-expectations";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import {
  createDefaultSample,
  nodesByOrder,
} from "@/tests/fixtures/sample-graph-helper";

const { fail, finish } = createVerification("Sample geometry");

const models = new Map<SampleGraphKind, GraphModel>();
for (const kind of sampleGraphKinds) {
  const model = createDefaultSample(kind);
  models.set(kind, model);

  const fixed = fixedSamplePoints[kind];
  if (fixed) {
    const nodes = nodesByOrder(model);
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

  if (expectation.noCrossings) {
    const crossings = countStrictEdgeCrossings(model);
    if (crossings !== 0) {
      fail(
        `${kind}: expected a crossing-free straight-line layout, got ${crossings} crossings`,
      );
    }
  }

  if (
    expectation.noEdgeNodeOverlaps &&
    countEdgeNodeOverlaps(model, 1.5) !== 0
  ) {
    fail(`${kind}: expected no edge to pass through another node`);
  }

  if (expectation.unitEdgeLength && !hasNearlyEqualEdgeLengths(model, 2)) {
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
    const nodes = nodesByOrder(houseX);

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
    const nodes = nodesByOrder(octahedral);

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

function hasNearlyEqualEdgeLengths(
  model: GraphModel,
  tolerance: number,
): boolean {
  const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
  const lengths = model.edges.map((edge) => {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    return source && target
      ? Math.hypot(source.x - target.x, source.y - target.y)
      : Number.NaN;
  });

  const first = lengths[0];
  return lengths.every(
    (length) =>
      Number.isFinite(length) && Math.abs(length - first) <= tolerance,
  );
}

function countEdgeNodeOverlaps(model: GraphModel, tolerance: number): number {
  const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
  let count = 0;

  for (const edge of model.edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) continue;

    for (const node of model.nodes) {
      if (node.id === edge.source || node.id === edge.target) continue;
      if (
        distanceToSegment(
          { x: node.x, y: node.y },
          { x: source.x, y: source.y },
          { x: target.x, y: target.y },
        ) <= tolerance
      ) {
        count += 1;
      }
    }
  }

  return count;
}

function countStrictEdgeCrossings(model: GraphModel): number {
  const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
  let count = 0;

  for (let first = 0; first < model.edges.length; first += 1) {
    for (let second = first + 1; second < model.edges.length; second += 1) {
      const aEdge = model.edges[first];
      const bEdge = model.edges[second];
      if (
        aEdge.source === bEdge.source ||
        aEdge.source === bEdge.target ||
        aEdge.target === bEdge.source ||
        aEdge.target === bEdge.target
      ) {
        continue;
      }

      const a = nodeById.get(aEdge.source);
      const b = nodeById.get(aEdge.target);
      const c = nodeById.get(bEdge.source);
      const d = nodeById.get(bEdge.target);
      if (!a || !b || !c || !d) continue;

      if (
        segmentsStrictlyIntersect(
          { x: a.x, y: a.y },
          { x: b.x, y: b.y },
          { x: c.x, y: c.y },
          { x: d.x, y: d.y },
        )
      ) {
        count += 1;
      }
    }
  }

  return count;
}

function segmentsStrictlyIntersect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): boolean {
  const first = orientation(a, b, c);
  const second = orientation(a, b, d);
  const third = orientation(c, d, a);
  const fourth = orientation(c, d, b);

  return first * second < 0 && third * fourth < 0;
}

function orientation(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function distanceToSegment(
  point: { x: number; y: number },
  start: { x: number; y: number },
  end: { x: number; y: number },
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  const projection =
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  if (projection <= 0 || projection >= 1) {
    return Number.POSITIVE_INFINITY;
  }

  const projected = {
    x: start.x + projection * dx,
    y: start.y + projection * dy,
  };

  return Math.hypot(point.x - projected.x, point.y - projected.y);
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
    const nodes = nodesByOrder(model);
    const byId = new Map(nodes.map((node) => [node.id, node]));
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
    const cross = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number },
    ) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    for (let i = 0; i < model.edges.length; i++) {
      const e = model.edges[i]!;
      const a = byId.get(e.source)!,
        b = byId.get(e.target)!;
      for (const f of model.edges.slice(i + 1)) {
        if (
          [f.source, f.target].some((id) => id === e.source || id === e.target)
        )
          continue;
        const c = byId.get(f.source)!,
          d = byId.get(f.target)!;
        if (
          cross(a, b, c) * cross(a, b, d) < -0.001 &&
          cross(c, d, a) * cross(c, d, b) < -0.001
        ) {
          fail(`${kind}: nonincident straight edges ${e.id}/${f.id} cross`);
        }
      }
      for (const n of nodes) {
        if (n.id === e.source || n.id === e.target) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((n.x - a.x) * dx + (n.y - a.y) * dy) / (dx * dx + dy * dy),
          ),
        );
        if (Math.hypot(n.x - a.x - t * dx, n.y - a.y - t * dy) < 30 - 0.001)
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

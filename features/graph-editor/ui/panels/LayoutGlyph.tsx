import type { LayoutKind } from "../../layouts/manual-layouts";

type Point = readonly [x: number, y: number];
type Glyph = {
  nodes: readonly Point[];
  edges?: readonly (readonly [number, number])[];
  /** Guide outlines: rings, levels, or groups. */
  guide?: string;
  arrows?: boolean;
};

function ring(count: number, radius: number): Point[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return [
      round(24 + Math.cos(angle) * radius),
      round(12 + Math.sin(angle) * radius),
    ];
  });
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function circle(radius: number) {
  return `M${24 - radius} 12a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
}

/** The shape each layout produces, drawn in a 48 x 24 box. */
const glyphs: Record<LayoutKind, Glyph> = {
  force: {
    nodes: [
      [10, 7],
      [23, 3],
      [38, 8],
      [17, 20],
      [32, 20],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [0, 3],
      [1, 3],
      [1, 4],
      [2, 4],
    ],
  },
  bfs: {
    nodes: [
      [24, 3],
      [14, 12],
      [34, 12],
      [8, 21],
      [24, 21],
      [40, 21],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 4],
      [2, 5],
    ],
    guide: "M4 7.5H44M4 16.5H44",
  },
  spread: {
    nodes: [
      [17, 12],
      [31, 12],
    ],
    guide: "M11 12H4M7 9L4 12L7 15M37 12H44M41 9L44 12L41 15",
  },
  tree: {
    nodes: [
      [24, 3],
      [14, 12],
      [34, 12],
      [8, 21],
      [20, 21],
      [34, 21],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 5],
    ],
  },
  dagLayer: {
    nodes: [
      [24, 3],
      [13, 12],
      [35, 12],
      [24, 21],
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ],
    arrows: true,
  },
  bipartite: {
    nodes: [
      [14, 3],
      [14, 12],
      [14, 21],
      [34, 3],
      [34, 12],
      [34, 21],
    ],
    edges: [
      [0, 3],
      [0, 4],
      [1, 3],
      [1, 5],
      [2, 4],
    ],
  },
  scc: {
    nodes: [
      [9, 7],
      [17, 12],
      [9, 17],
      [32, 7],
      [40, 12],
      [32, 17],
    ],
    edges: [[1, 3]],
    guide:
      "M7 2H15A6 6 0 0 1 21 8V16A6 6 0 0 1 15 22H7A3 3 0 0 1 4 19V5A3 3 0 0 1 7 2M33 2H41A3 3 0 0 1 44 5V19A3 3 0 0 1 41 22H33A5 5 0 0 1 28 17V7A5 5 0 0 1 33 2",
  },
  radial: {
    nodes: [[24, 12], ...ring(6, 9)],
    edges: [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [0, 6],
    ],
  },
  circle: {
    nodes: ring(6, 9),
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 0],
    ],
  },
  grid: {
    nodes: [3, 12, 21].flatMap((y) => [12, 24, 36].map((x): Point => [x, y])),
  },
  line: {
    nodes: [
      [6, 12],
      [18, 12],
      [30, 12],
      [42, 12],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  },
  concentric: {
    nodes: [...ring(3, 4), ...ring(6, 10)],
    guide: `${circle(4)}${circle(10)}`,
  },
};

export function LayoutGlyph({ kind }: { kind: LayoutKind }) {
  const { arrows, edges = [], guide, nodes } = glyphs[kind];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 24"
      className="h-6 w-12 shrink-0 overflow-visible"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {guide ? <path d={guide} opacity="0.45" /> : null}
      <path
        d={edges
          .map(([from, to]) =>
            arrows
              ? arrowPath(nodes[from]!, nodes[to]!)
              : `M${nodes[from]!.join(" ")}L${nodes[to]!.join(" ")}`,
          )
          .join("")}
        opacity="0.7"
      />
      {nodes.map(([x, y]) => (
        <circle
          key={`${x},${y}`}
          cx={x}
          cy={y}
          r={kind === "spread" ? 4 : 2}
          fill="currentColor"
          stroke="none"
        />
      ))}
    </svg>
  );
}

function arrowPath([x1, y1]: Point, [x2, y2]: Point) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const at = (x: number, y: number, offset: number, distance: number) =>
    `${round(x + Math.cos(angle + offset) * distance)} ${round(y + Math.sin(angle + offset) * distance)}`;
  const tipX = x2 - Math.cos(angle) * 3.5;
  const tipY = y2 - Math.sin(angle) * 3.5;
  const tip = at(tipX, tipY, 0, 0);

  return `M${x1} ${y1}L${tip}M${at(tipX, tipY, Math.PI - 0.6, 4)}L${tip}L${at(tipX, tipY, Math.PI + 0.6, 4)}`;
}

import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { createVerification } from "../assertions";
import {
  AUTOMATON,
  createTikzPair,
  routeGraph,
} from "@/tests/fixtures/tikz-fixtures";

const { expect, finish } = createVerification("Graph after typing TikZ");

const TRIANGLE = String.raw`\begin{tikzpicture}[every node/.style={circle,draw}]
  \node (a) at (0,0) {a};
  \node (b) at (2,0) {b};
  \node (c) at (2,2) {c};
  \draw (a) -- (b);
  \draw (b) -- node[draw=none] {3} (c);
\end{tikzpicture}
`;

/** Marks what is the same as before with `=`, changed with `~`, new with `+`. */
function describeChange(before: GraphModel, after: GraphModel) {
  const mark = <T extends { id: string }>(old: readonly T[], item: T) =>
    old.includes(item) ? "=" : old.some(({ id }) => id === item.id) ? "~" : "+";
  const labelOf = (id: string) =>
    after.nodes.find((node) => node.id === id)!.label;
  return [
    ...after.nodes.map(
      (node) =>
        `${mark(before.nodes, node)}${node.label} ${node.x / 80},${-node.y / 80 || 0}`,
    ),
    ...after.edges.map(
      (edge) =>
        `${mark(before.edges, edge)}${labelOf(edge.source)}>${labelOf(edge.target)}${edge.label ? ` ${edge.label}` : ""}`,
    ),
  ].join(", ");
}

const CHANGES: [
  title: string,
  change: (text: string) => string,
  graph: string,
][] = [
  [
    "a comment changes nothing",
    (text) => text.replace("{a};", "{a}; % first"),
    "=a 0,0, =b 2,0, =c 2,2, =a>b, =b>c 3",
  ],
  [
    "another coordinate moves the node",
    (text) => text.replace("(2,0)", "(3,-1)"),
    "=a 0,0, ~b 3,-1, =c 2,2, =a>b, =b>c 3",
  ],
  [
    "another name and label keep the node and its edges",
    (text) => text.replaceAll("(b)", "(x)").replace("{b}", "{x}"),
    "=a 0,0, ~x 2,0, =c 2,2, =a>x, =x>c 3",
  ],
  [
    "a new place and label keep a node with the same name",
    (text) => text.replace("(b) at (2,0) {b}", "(b) at (3,1) {beta}"),
    "=a 0,0, ~beta 3,1, =c 2,2, =a>beta, =beta>c 3",
  ],
  [
    "nodes take the order of the text",
    (text) =>
      text
        .replace("  \\node (a) at (0,0) {a};\n", "")
        .replace("  \\draw (a)", "  \\node (a) at (0,0) {a};\n  \\draw (a)"),
    "=b 2,0, =c 2,2, =a 0,0, =a>b, =b>c 3",
  ],
  [
    "a line between others is a node between others",
    (text) =>
      text.replace("  \\node (b)", "  \\node (n) at (1,1) {n};\n  \\node (b)"),
    "=a 0,0, +n 1,1, =b 2,0, =c 2,2, =a>b, =b>c 3",
  ],
  [
    "another text changes the label",
    (text) => text.replace("{3}", "{4}"),
    "=a 0,0, =b 2,0, =c 2,2, =a>b, ~b>c 4",
  ],
  [
    "an edge to another node is another edge",
    (text) => text.replace("(a) -- (b)", "(a) -- (c)"),
    "=a 0,0, =b 2,0, =c 2,2, +a>c, =b>c 3",
  ],
  [
    "an arrow at the start turns the edge",
    (text) =>
      text
        .replace("\\draw (a)", "\\draw[->] (a)")
        .replace("\\draw (b)", "\\draw[<-] (b)"),
    "=a 0,0, =b 2,0, =c 2,2, =a>b, ~c>b 3",
  ],
  [
    "lines that go take their nodes and edges along",
    (text) =>
      text
        .replace("  \\node (c) at (2,2) {c};\n", "")
        .replace("  \\draw (b) -- node[draw=none] {3} (c);\n", ""),
    "=a 0,0, =b 2,0, =a>b",
  ],
  [
    // Both are straight in the text, so the canvas must not spread them.
    "a second line for the same edge is a second edge",
    (text) => text.replace("\\end{t", "  \\draw (a) -- (b);\n\\end{t"),
    "=a 0,0, =b 2,0, =c 2,2, ~a>b, =b>c 3, +a>b",
  ],
];

for (const [title, change, expected] of CHANGES) {
  const pair = createTikzPair();
  pair.type(TRIANGLE);
  const before = pair.graph;
  const text = change(TRIANGLE);
  const merge = pair.type(text);
  const found = describeChange(before, pair.graph);
  expect(
    text !== TRIANGLE && merge?.isNew === false && found === expected,
    `${title}, but: ${found}`,
  );
  expect(
    pair.text === text && pair.differences.isEmpty,
    `${title}: the text should stay as it was typed and fit the graph`,
  );
  serializeGraphModel(pair.graph);
}

{
  // What the canvas knows and the text does not say stays.
  const pair = createTikzPair();
  pair.type(TRIANGLE);
  const [a] = pair.graph.nodes;
  pair.draw({
    ...pair.graph,
    settings: { ...pair.graph.settings, indexBase: 1, weighted: false },
    edges: pair.graph.edges.map((edge) => ({ ...edge, weight: "7" })),
  });
  pair.type(pair.text.replace("(0,0)", "(0,1)").replace("{3}", "{5}"));
  const { edges, nodes, settings } = pair.graph;
  expect(
    settings.indexBase === 1 &&
      edges.every(({ weight }) => weight === "7") &&
      edges[1]!.label === "5" &&
      nodes[0]!.id === a!.id &&
      nodes[0]!.order === a!.order,
    "typing should keep settings, hidden weights and the order of the nodes",
  );
}

{
  // The size of the arrows counts once the text makes the graph directed.
  const pair = createTikzPair();
  pair.type(TRIANGLE.replace("\\end{t", "  \\draw[->] (c) -- (a);\n\\end{t"));
  const { settings } = pair.graph;
  pair.draw({ ...pair.graph, settings: { ...settings, arrowScale: 2 } });
  pair.type(pair.text.replace("\\draw (a)", "\\draw[->] (a)"));
  expect(
    !settings.directed &&
      pair.graph.settings.directed &&
      pair.graph.settings.arrowScale === 1 &&
      pair.differences.isEmpty,
    "a graph that becomes directed should take the arrows of the text",
  );
}

{
  // The bends of the text replace the routes of the canvas and back.
  const pair = createTikzPair();
  pair.type(TRIANGLE);
  pair.type(pair.text.replace("(a) -- (b)", "(a) to[bend left] (b)"));
  const bow = pair.graph.edges[0]!.routing?.bowPx ?? 0;
  const [route] = routeGraph(pair.graph).values();
  expect(
    Math.abs(bow + 46.19) < 0.01 &&
      Math.abs(route!.controlPointDistancesPx[0]! - bow) < 0.01,
    `a bend to the left should bend the edge on the canvas, not by ${bow}`,
  );
  pair.type(TRIANGLE);
  expect(
    pair.graph.edges[0]!.routing === undefined && pair.differences.isEmpty,
    "a straight line should leave the edge to the canvas again",
  );
}

{
  // Another picture takes the place of the graph.
  const pair = createTikzPair();
  pair.type(TRIANGLE);
  const before = pair.graph;
  const merge = pair.type(AUTOMATON);
  const { edges, nodes, settings } = pair.graph;
  expect(
    merge?.isNew === true &&
      nodes.length === 4 &&
      edges.length === 6 &&
      !nodes.some(({ id }) => before.nodes.some((node) => node.id === id)),
    "a pasted picture should bring its own nodes",
  );
  expect(
    settings.directed && settings.weighted && settings.allowSelfLoops,
    "a pasted picture should set the kind of graph",
  );
  expect(
    pair.text === AUTOMATON && pair.differences.isEmpty,
    "a pasted picture should stay as it is",
  );
  pair.type("");
  expect(
    pair.graph.nodes.length === 0 && pair.graph.edges.length === 0,
    "an emptied text should empty the graph",
  );
}

{
  // Pictures come in all sizes, and the canvas shows them at a readable one.
  const spread = (step: number) =>
    `\\begin{tikzpicture}\n${[0, 1, 2]
      .map((index) => `\\node[draw] (${index}) at (${index * step},0) {};`)
      .join("\n")}\n\\end{tikzpicture}\n`;
  for (const [step, gap] of [
    [0.25, 64],
    [1, 80],
    [2, 160],
    [10, 260],
  ] as const) {
    const pair = createTikzPair();
    pair.type(spread(step));
    const [first, second] = pair.graph.nodes;
    expect(
      Math.abs(second!.x - first!.x - gap) < 0.5,
      `nodes ${step} cm apart should be ${gap} px apart on the canvas, not ${second!.x - first!.x}`,
    );
    pair.draw({
      ...pair.graph,
      nodes: pair.graph.nodes.map((node, index) =>
        index === 2 ? { ...node, y: node.y - gap } : node,
      ),
    });
    expect(
      pair.text.includes(`(2) at (${2 * step},${step})`),
      `a drawn step should be ${step} cm on paper:\n${pair.text}`,
    );
  }
}

{
  // A text with a mistake changes nothing.
  const pair = createTikzPair();
  pair.type(TRIANGLE);
  const { document, graph } = pair;
  const merge = pair.type(TRIANGLE.replace("(b) at (2,0)", "(b) at (2,"));
  expect(
    merge === null && pair.graph === graph && pair.document === document,
    "a text with a mistake should leave the graph alone",
  );
}

finish();

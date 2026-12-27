import type {
  GraphEdge,
  GraphModel,
  GraphNode,
  GraphSettings,
} from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import {
  AUTOMATON,
  createTikzPair,
  FOREACH,
  HANDWRITTEN,
  SCOPES,
} from "@/tests/fixtures/tikz-fixtures";

const { expect, finish } = createVerification("TikZ after drawing");

const PLAIN = String.raw`\begin{tikzpicture}[every node/.style={circle,draw},->]
  % the corners
  \node (a) at (0,0) {a}; % start
  \node (b) at (2,0) {b};
  \node[thick] (c) at (2,2) {$c$};
  \draw (a) -- node[above,draw=none] {3} (b);
  \draw (b) -- (c);   % right side
  \draw[help lines,-] (0,0) grid (2,2);
\end{tikzpicture}
`;

const FONTS = String.raw`\begin{tikzpicture}[node distance=1cm]
  \node[draw] (a) {\textbf{a}};
  \node[draw,right=of a] (b) {{\small b}};
\end{tikzpicture}
`;

const PATH = String.raw`\begin{tikzpicture}[v/.style={circle,draw}]
  \node[v] (a) at (0,0) {a}; \node[v] (b) at (1,0) {b}; \node[v] (c) at (2,0) {c};
  \draw[->,thick] (a) -- (b) -- (c) -- (a); % a round trip
\end{tikzpicture}
`;

const COPY = String.raw`\begin{tikzpicture}[every node/.style={circle,draw}]
  \node (a) at (0,0) {a};
  \node (b) at (2,0) {b};
  \node (b) at (2,2) {c}; % a copied line
  \draw (a) -- (b);
\end{tikzpicture}
`;

type Change = (graph: GraphModel) => GraphModel;

/** A place on the canvas, given in the centimetres of the paper. */
const at = (x: number, y: number) => ({ x: x * 80, y: -y * 80 });

const idOf = (graph: GraphModel, label: string) =>
  graph.nodes.find((node) => node.label === label)!.id;

/** An edge goes by the labels of its two ends. */
const joins = (graph: GraphModel, edge: GraphEdge, name: string) =>
  [edge.source, edge.target]
    .map((id) => graph.nodes.find((node) => node.id === id)!.label)
    .join("") === name;

const node =
  (label: string, patch: Partial<GraphNode>): Change =>
  (graph) => ({
    ...graph,
    nodes: graph.nodes.map((item) =>
      item.label === label ? { ...item, ...patch } : item,
    ),
  });

const edge =
  (name: string, patch: Partial<GraphEdge>): Change =>
  (graph) => ({
    ...graph,
    edges: graph.edges.map((item) =>
      joins(graph, item, name) ? { ...item, ...patch } : item,
    ),
  });

const reverse =
  (name: string): Change =>
  (graph) => ({
    ...graph,
    edges: graph.edges.map((item) =>
      joins(graph, item, name)
        ? { ...item, source: item.target, target: item.source }
        : item,
    ),
  });

const withoutNode =
  (label: string): Change =>
  (graph) => {
    const lost = idOf(graph, label);
    return {
      ...graph,
      nodes: graph.nodes.filter(({ id }) => id !== lost),
      edges: graph.edges.filter(
        ({ source, target }) => source !== lost && target !== lost,
      ),
    };
  };

const withoutEdge =
  (name: string): Change =>
  (graph) => ({
    ...graph,
    edges: graph.edges.filter((item) => !joins(graph, item, name)),
  });

const addNode =
  (label: string, place: { x: number; y: number }): Change =>
  (graph) => ({
    ...graph,
    nodes: [
      ...graph.nodes,
      { id: `new ${label}`, label, order: graph.nodes.length, ...place },
    ],
  });

const addEdge =
  (from: string, to: string, patch: Partial<GraphEdge> = {}): Change =>
  (graph) => ({
    ...graph,
    edges: [
      ...graph.edges,
      {
        id: `new ${from} ${to}`,
        source: idOf(graph, from),
        target: idOf(graph, to),
        ...patch,
      },
    ],
  });

const settings =
  (patch: Partial<GraphSettings>): Change =>
  (graph) => ({ ...graph, settings: { ...graph.settings, ...patch } });

const all =
  (...changes: Change[]): Change =>
  (graph) =>
    changes.reduce((next, change) => change(next), graph);

/** The lines that a change took out of a text and put into it. */
function compareLines(before: string, after: string) {
  const [old, next] = [before.split("\n"), after.split("\n")];
  return [
    ...old
      .filter((line) => !next.includes(line))
      .map((line) => `- ${line.trim()}`),
    ...next
      .filter((line) => !old.includes(line))
      .map((line) => `+ ${line.trim()}`),
  ].join("\n");
}

const CHANGES: [title: string, text: string, change: Change, lines: string][] =
  [
    [
      "a moved node gets another coordinate",
      PLAIN,
      node("b", at(2.5, -0.25)),
      String.raw`
- \node (b) at (2,0) {b};
+ \node (b) at (2.5,-0.25) {b};
`,
    ],
    [
      "a node named after its label is renamed with it",
      PLAIN,
      node("b", { label: "beta" }),
      String.raw`
- \node (b) at (2,0) {b};
- \draw (a) -- node[above,draw=none] {3} (b);
- \draw (b) -- (c);   % right side
+ \node (beta) at (2,0) {beta};
+ \draw (a) -- node[above,draw=none] {3} (beta);
+ \draw (beta) -- (c);   % right side
`,
    ],
    [
      "special characters are escaped",
      PLAIN,
      node("$c$", { label: "50% & x_1" }),
      String.raw`
- \node[thick] (c) at (2,2) {$c$};
+ \node[thick] (c) at (2,2) {50\% \& x\_1};
`,
    ],
    [
      "a color comes with its definition",
      PLAIN,
      node("a", { color: "red" }),
      String.raw`
- \node (a) at (0,0) {a}; % start
+ \definecolor{ge-red}{HTML}{B91C1C} \definecolor{ge-red-light}{HTML}{FEE2E2}
+ \tikzset{ge red/.style={draw=ge-red,fill=ge-red-light}}
+ \node[ge red] (a) at (0,0) {a}; % start
`,
    ],
    [
      "a label keeps the options around it",
      PLAIN,
      edge("ab", { label: "12" }),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
+ \draw (a) -- node[above,draw=none] {12} (b);
`,
    ],
    [
      "a label can go",
      PLAIN,
      edge("ab", { label: "" }),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
+ \draw (a) -- (b);
`,
    ],
    [
      "a new label looks like the others",
      PLAIN,
      edge("b$c$", { label: "5" }),
      String.raw`
- \draw (b) -- (c);   % right side
+ \draw (b) -- node[above,draw=none] {5} (c);   % right side
`,
    ],
    [
      "a bend is written as an angle",
      PLAIN,
      edge("ab", { routing: { bowPx: -40 } }),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
+ \draw (a) to[bend left=26.6] node[above,draw=none] {3} (b);
`,
    ],
    [
      "an uneven bend is written as two angles",
      PLAIN,
      edge("b$c$", { routing: { bowPx: 40, bowT: 0.3 } }),
      String.raw`
- \draw (b) -- (c);   % right side
+ \draw (b) to[out=50,in=-70,out looseness=0.55,in looseness=1.36] (c);   % right side
`,
    ],
    [
      "a line gets a color of its own",
      PLAIN,
      edge("ab", { color: "blue" }),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
+ \definecolor{ge-blue}{HTML}{1D4ED8}
+ \draw[draw=ge-blue] (a) -- node[above,draw=none] {3} (b);
`,
    ],
    [
      "a turned edge changes its ends",
      PLAIN,
      reverse("ab"),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
+ \draw (b) -- node[above,draw=none] {3} (a);
`,
    ],
    [
      "arrows go where they are set",
      PLAIN,
      settings({ directed: false }),
      String.raw`
- \begin{tikzpicture}[every node/.style={circle,draw},->]
+ \begin{tikzpicture}[every node/.style={circle,draw}]
`,
    ],
    [
      "the size of the arrows is written where they are set",
      PLAIN,
      settings({ arrowScale: 1.4 }),
      String.raw`
- \begin{tikzpicture}[every node/.style={circle,draw},->]
+ \begin{tikzpicture}[every node/.style={circle,draw},-{Stealth[scale=1.4]}]
`,
    ],
    [
      "a deleted edge takes its line along",
      PLAIN,
      withoutEdge("ab"),
      String.raw`
- \draw (a) -- node[above,draw=none] {3} (b);
`,
    ],
    [
      "a deleted node takes its edges along",
      PLAIN,
      withoutNode("a"),
      String.raw`
- \node (a) at (0,0) {a}; % start
- \draw (a) -- node[above,draw=none] {3} (b);
`,
    ],
    [
      "a new node looks like the others",
      PLAIN,
      addNode("d", at(0, 2)),
      String.raw`
+ \node (d) at (0,2) {d};
`,
    ],
    [
      "a new edge looks like the others",
      PLAIN,
      addEdge("a", "$c$", { label: "7" }),
      String.raw`
+ \draw (a) -- node[above,draw=none] {7} (c);
`,
    ],
    [
      "a new loop has its direction",
      PLAIN,
      addEdge("a", "a", { routing: { loopDirectionDeg: 0, loopSweepDeg: 60 } }),
      String.raw`
+ \draw (a) to[loop,out=120,in=60,min distance=10mm] (a);
`,
    ],
    [
      "hidden labels are empty",
      PLAIN,
      settings({ showNodeLabels: false }),
      String.raw`
- \node (a) at (0,0) {a}; % start
- \node (b) at (2,0) {b};
- \node[thick] (c) at (2,2) {$c$};
+ \node (a) at (0,0) {}; % start
+ \node (b) at (2,0) {};
+ \node[thick] (c) at (2,2) {};
`,
    ],
    [
      "an empty graph keeps what the canvas does not show",
      PLAIN,
      (graph) => ({ ...graph, nodes: [], edges: [] }),
      String.raw`
- \node (a) at (0,0) {a}; % start
- \node (b) at (2,0) {b};
- \node[thick] (c) at (2,2) {$c$};
- \draw (a) -- node[above,draw=none] {3} (b);
- \draw (b) -- (c);   % right side
`,
    ],
    [
      "a label keeps the font commands around it",
      FONTS,
      node("a", { label: "c" }),
      String.raw`
- \node[draw] (a) {\textbf{a}};
+ \node[draw] (a) {\textbf{c}};
`,
    ],
    [
      "a group is left as it is around a new label",
      FONTS,
      node("b", { label: "c" }),
      String.raw`
- \node[draw,right=of a] (b) {{\small b}};
+ \node[draw,right=of a] (c) {{\small c}};
`,
    ],
    [
      "what was placed beside a moved node stays where it is",
      AUTOMATON,
      node("$q_1$", at(2, 2)),
      String.raw`
- \node[state] (q_1) [above right=of q_0] {$q_1$};
- \node[state,accepting](q_3) [below right=of q_1] {$q_3$};
+ \node[state] (q_1) at (2,2) {$q_1$};
+ \node[state,accepting](q_3) at (2.83,0) {$q_3$};
`,
    ],
    [
      "one edge of a long path changes alone",
      AUTOMATON,
      edge("$q_0$$q_2$", { label: "x" }),
      String.raw`
- edge  node [swap] {1} (q_2)
+ edge  node [swap] {x} (q_2)
`,
    ],
    [
      "a path falls apart when one of its edges goes",
      AUTOMATON,
      withoutEdge("$q_0$$q_1$"),
      String.raw`
- \path[->]
- (q_0) edge  node {0} (q_1)
- edge  node [swap] {1} (q_2)
- (q_1) edge  node  {1} (q_3)
- edge [loop above] node {0} ()
- (q_2) edge  node [swap] {0} (q_3)
- edge [loop below] node {1} ();
+ \path[->] (q_0) edge node [swap] {1} (q_2);
+ \path[->] (q_1) edge node  {1} (q_3);
+ \path[->] (q_1) edge[loop above] node {0} (q_1);
+ \path[->] (q_2) edge node [swap] {0} (q_3);
+ \path[->] (q_2) edge[loop below] node {1} (q_2);
`,
    ],
    [
      "a loop points elsewhere",
      AUTOMATON,
      edge("$q_1$$q_1$", {
        routing: { loopDirectionDeg: 90, loopSweepDeg: 60 },
      }),
      String.raw`
- edge [loop above] node {0} ()
+ edge [out=30,in=330,loop] node {0} ()
`,
    ],
    [
      "a loop is written out when one of its nodes changes",
      FOREACH,
      node("$v_{2}$", { color: "red" }),
      String.raw`
- \foreach \i in {0,...,4} \node[v] (n\i) at ({90+72*\i}:\r) {$v_{\i}$};
+ \definecolor{ge-red}{HTML}{B91C1C} \definecolor{ge-red-light}{HTML}{FEE2E2}
+ \tikzset{ge red/.style={draw=ge-red,fill=ge-red-light}}
+ \node[v] (n0) at ({90+72*0}:\r) {$v_{0}$};
+ \node[v] (n1) at ({90+72*1}:\r) {$v_{1}$};
+ \node[v,ge red] (n2) at ({90+72*2}:\r) {$v_{2}$};
+ \node[v] (n3) at ({90+72*3}:\r) {$v_{3}$};
+ \node[v] (n4) at ({90+72*4}:\r) {$v_{4}$};
`,
    ],
    [
      "a loop is written out when one of its edges goes",
      FOREACH,
      withoutEdge("$v_{0}$$v_{1}$"),
      String.raw`
- \foreach \u/\v in {0/1,1/2,2/3,3/4,4/0} \draw[thick] (n\u) -- (n\v);
+ \draw[thick] (n1) -- (n2);
+ \draw[thick] (n2) -- (n3);
+ \draw[thick] (n3) -- (n4);
+ \draw[thick] (n4) -- (n0);
`,
    ],
    [
      "coordinates follow the scale of the picture",
      HANDWRITTEN,
      node("b", at(3, 0.75)),
      String.raw`
- \node (a) at (0,0) {a}; \node[fill=yellow!30] (b) at (1,0) {b}; % KEEP
- \draw[<-,red,dashed] (b) to[bend right] node[draw=none]{x\_1} (c);
+ \node (a) at (0,0) {a}; \node[fill=yellow!30] (b) at (2,0.5) {b}; % KEEP
+ \draw[<-,red,dashed] (b) to[bend right=27] node[draw=none]{x\_1} (c);
`,
    ],
    [
      "new elements follow the scale of the picture",
      HANDWRITTEN,
      all(addNode("d", at(6, 0)), addEdge("b", "d")),
      String.raw`
+ \node (d) at (4,0) {d};
+ \draw[->] (b) -- (d);
`,
    ],
    [
      "a text beside a node changes there",
      HANDWRITTEN,
      node("$c$", { label: "$d$" }),
      String.raw`
- \node[label=above:$c$,inner sep=2pt,fill] (c) at (1,1) {};
+ \node[label=above:$d$,inner sep=2pt,fill] (c) at (1,1) {};
`,
    ],
    [
      "a color of the author gives way to another",
      HANDWRITTEN,
      edge("$c$b", { color: "blue" }),
      String.raw`
- \draw[<-,red,dashed] (b) to[bend right] node[draw=none]{x\_1} (c);
+ \definecolor{ge-blue}{HTML}{1D4ED8}
+ \draw[<-,draw=ge-blue,dashed] (b) to[bend right] node[draw=none]{x\_1} (c);
`,
    ],
    [
      "coordinates follow the scope around them",
      SCOPES,
      node("s", at(3, 1)),
      String.raw`
- \path (0,0) node[draw] (s) {s} (2,0) node[draw,fill=red!10] (t) {t} (1,1) node[draw] {u};
- \draw (s) to[out=60,in=120] (t);
+ \node[draw] (s) at (0.59,1.09) {s};
+ \node[draw,fill=red!10] (t) at (2,0) {t};
+ \node[draw] (u) at (1,1) {u};
+ \draw (s) to[bend left=51.6,looseness=1.37] (t);
`,
    ],
    [
      "a point with a label becomes a node",
      SCOPES,
      (graph) => ({
        ...graph,
        nodes: graph.nodes.map((item, index) =>
          index === 0 ? { ...item, label: "P" } : item,
        ),
      }),
      String.raw`
- \coordinate (p) at (0,0); \coordinate (q) at (2,0); \coordinate (r) at (1,1.5);
+ \node[draw] (p) at (0,0) {P}; \coordinate (q) at (2,0); \coordinate (r) at (1,1.5);
`,
    ],
    [
      "one line of a path gets a color of its own",
      PATH,
      edge("bc", { color: "red" }),
      String.raw`
- \draw[->,thick] (a) -- (b) -- (c) -- (a); % a round trip
+ \definecolor{ge-red}{HTML}{B91C1C}
+ \draw[->,thick] (a) -- (b);
+ \draw[->,thick,draw=ge-red] (b) -- (c);
+ \draw[->,thick] (c) -- (a); % a round trip
`,
    ],
    [
      "a node whose name went to another gets one of its own",
      COPY,
      addEdge("a", "b"),
      String.raw`
- \node (b) at (2,0) {b};
+ \node (v0) at (2,0) {b};
+ \draw (a) -- (v0);
`,
    ],
    [
      "a path as a whole loses its arrows",
      PATH,
      settings({ directed: false }),
      String.raw`
- \draw[->,thick] (a) -- (b) -- (c) -- (a); % a round trip
+ \draw[thick] (a) -- (b) -- (c) -- (a); % a round trip
`,
    ],
  ];

for (const [title, text, change, lines] of CHANGES) {
  const pair = createTikzPair();
  const isRead = pair.type(text) !== null;
  const original = pair.graph;
  pair.draw(change(original));
  const found = compareLines(text, pair.text);
  expect(
    isRead && pair.document.picture.problems.length === 0,
    `${title}: the text should be readable before and after`,
  );
  expect(pair.differences.isEmpty, `${title}: the text should fit the graph`);
  expect(found === lines.trim(), `${title}, but:\n${found}`);
  pair.draw(original);
  expect(
    pair.differences.isEmpty,
    `${title}: the text should fit the graph after undoing the change`,
  );
}

{
  // What was added for a change goes with it.
  const pair = createTikzPair();
  pair.type(PLAIN);
  const original = pair.graph;
  for (const change of [
    node("a", { color: "red" }),
    edge("ab", { color: "blue" }),
    node("b", at(1, 1)),
    node("$c$", { label: "x" }),
    addNode("d", at(0, 2)),
  ]) {
    pair.draw(change(original));
    pair.draw(original);
    expect(
      compareLines(PLAIN, pair.text) === "",
      `drawing back should restore the text:\n${compareLines(PLAIN, pair.text)}`,
    );
  }
}

{
  // Rounding a place turns a short edge, and a wide bend shows it.
  const turned = Array.from({ length: 24 }, (_, step) => (step * Math.PI) / 12);
  for (const angle of turned) {
    const pair = createTikzPair();
    pair.type(HANDWRITTEN);
    const a = pair.graph.nodes.find(({ label }) => label === "a")!;
    pair.draw(
      all(
        node("b", {
          x: a.x + 27.4 * Math.cos(angle),
          y: a.y + 27.4 * Math.sin(angle),
        }),
        edge("ab", { routing: { bowPx: 175, bowT: 0.8 } }),
      )(pair.graph),
    );
    expect(
      pair.text.includes("% KEEP") && pair.differences.isEmpty,
      `a wide bend of a short edge should not rewrite the text:\n${pair.text}`,
    );
  }
}

{
  // New lines go where their kind is.
  const pair = createTikzPair();
  pair.type(PLAIN);
  pair.draw(
    all(
      addNode("d", at(0, 2)),
      addEdge("$c$", "d"),
      addEdge("d", "a"),
    )(pair.graph),
  );
  expect(
    pair.text ===
      PLAIN.replace("{$c$};\n", "{$c$};\n  \\node (d) at (0,2) {d};\n").replace(
        "% right side\n",
        "% right side\n  \\draw (c) -- (d);\n  \\draw (d) -- (a);\n",
      ),
    `new nodes and edges should follow the last of their kind:\n${pair.text}`,
  );
}

{
  // Edges can be written in a different order from the edit that added them.
  const pair = createTikzPair();
  pair.type(String.raw`\begin{tikzpicture}
  \node (a) at (0,0) {a};
  \node (b) at (1,0) {b};
  \draw (a) -- (b); % retained
  \node (c) at (2,0) {c};
  \node (d) at (3,0) {d};
\end{tikzpicture}`);
  const original = pair.document.edgeIds[0];
  pair.draw(
    all(
      addNode("e", at(4, 0)),
      addEdge("c", "e"),
      addEdge("a", "c"),
      addEdge("b", "d"),
      addEdge("d", "e"),
    )(pair.graph),
  );
  expect(
    pair.document.edgeIds.join() ===
      [original, "new a c", "new c e", "new b d", "new d e"].join() &&
      pair.differences.isEmpty &&
      pair.text.includes("% retained"),
    `IDs must follow the text at each insertion point:\n${pair.text}`,
  );
}

{
  // Text of the editor itself is written anew for another layout.
  const pair = createTikzPair();
  const place = (graph: GraphModel, step: number) => ({
    ...graph,
    nodes: graph.nodes.map((item, index) => ({
      ...item,
      ...at(index * step, index),
    })),
  });
  pair.draw(
    all(
      addNode("1", at(0, 0)),
      addNode("2", at(1, 0)),
      addNode("3", at(2, 0)),
      addEdge("1", "2"),
    )(pair.graph),
  );
  pair.draw(place(pair.graph, 3));
  expect(
    pair.document.generated &&
      pair.text.includes("(1) at (0,0) {1};") &&
      pair.text.includes("(3) at (6,2) {3};"),
    `a new layout should start at the corner of the paper:\n${pair.text}`,
  );
  const typed = pair.text.replace("{3};", "{3}; % the last one");
  pair.type(typed);
  pair.draw(place(pair.graph, 2));
  expect(
    pair.text.includes("(3) at (4,2) {3}; % the last one"),
    `text that was edited should survive another layout:\n${pair.text}`,
  );
}

finish();

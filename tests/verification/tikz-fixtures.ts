import { createEmptyGraphModel } from "../../features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "../../features/graph-editor/core/graph/model";
import { computeEdgeRouting } from "../../features/graph-editor/core/layout/edge-routing";
import {
  createTikzDocumentTask,
  findTikzDifferences,
} from "../../features/graph-editor/io/tikz/tikz-document";
import type { EdgeRoutes } from "../../features/graph-editor/io/tikz/tikz-graph";
import {
  mergeTikzText,
  pinEdgeShapes,
} from "../../features/graph-editor/io/tikz/tikz-merge";
import type { TikzPicture } from "../../features/graph-editor/io/tikz/tikz-picture";
import { updateTikzDocumentTask } from "../../features/graph-editor/io/tikz/tikz-update";

/** The example of an automaton that many TikZ documents start from. */
export const AUTOMATON = String.raw`\begin{tikzpicture}[shorten >=1pt,node distance=2cm,on grid,auto]
   \node[state,initial] (q_0)   {$q_0$};
   \node[state] (q_1) [above right=of q_0] {$q_1$};
   \node[state] (q_2) [below right=of q_0] {$q_2$}; % KEEP
   \node[state,accepting](q_3) [below right=of q_1] {$q_3$};
   \draw[help lines] (0,0) grid (3,3);
    \path[->]
    (q_0) edge  node {0} (q_1)
          edge  node [swap] {1} (q_2)
    (q_1) edge  node  {1} (q_3)
          edge [loop above] node {0} ()
    (q_2) edge  node [swap] {0} (q_3)
          edge [loop below] node {1} ();
\end{tikzpicture}
`;

export const FOREACH = String.raw`\begin{tikzpicture}[v/.style={circle,draw,fill=blue!20}]
  % KEEP
  \draw[help lines] (-3,-3) grid (3,3);
  \def\r{2}
  \foreach \i in {0,...,4} \node[v] (n\i) at ({90+72*\i}:\r) {$v_{\i}$};
  \foreach \u/\v in {0/1,1/2,2/3,3/4,4/0} \draw[thick] (n\u) -- (n\v);
\end{tikzpicture}
`;

export const HANDWRITTEN = String.raw`\begin{tikzpicture}[scale=1.5, every node/.style={circle, draw}, >=stealth]
  \draw[help lines] (0,0) grid (2,2);
  \node (a) at (0,0) {a}; \node[fill=yellow!30] (b) at (1,0) {b}; % KEEP
  \node[label=above:$c$,inner sep=2pt,fill] (c) at (1,1) {};
  \draw[->] (a) -- (b) node[midway,above,draw=none] {3};
  \draw[<-,red,dashed] (b) to[bend right] node[draw=none]{x\_1} (c);
  \draw[->] (a) .. controls (0.2,0.8) and (0.5,1) .. (c);
  \draw (a) -- (0.5,-1);
  \node[draw=none] at (0,2) {title};
\end{tikzpicture}
`;

export const SCOPES = String.raw`\begin{tikzpicture}[->]
  \draw[help lines,-] (0,0) grid (2,2);
  \coordinate (p) at (0,0); \coordinate (q) at (2,0); \coordinate (r) at (1,1.5);
  % KEEP
  \draw[blue] (p) -- node[left] {a} (r) -- node[right] {b} (q);
  \draw (p) to[bend right=20,"c"'] (q);
  \begin{scope}[xshift=3cm,rotate=30,xscale=-1]
    \path (0,0) node[draw] (s) {s} (2,0) node[draw,fill=red!10] (t) {t} (1,1) node[draw] {u};
    \draw (s) to[out=60,in=120] (t);
    \draw (s) to[loop left] (s);
  \end{scope}
  \draw (q) |- (s);
\end{tikzpicture}
`;

export function runTask<T>(task: Generator<void, T>) {
  let step = task.next();
  while (!step.done) step = task.next();
  return step.value;
}

export const routeGraph = (graph: GraphModel): EdgeRoutes =>
  computeEdgeRouting(graph, {
    mode: graph.settings.autoEdgeRouting ? "quality" : "simple",
  });

/** One line for each node and edge, with positions in centimetres. */
export function describePicture({ edges, nodes }: TikzPicture) {
  const number = (value: number) => String(Number(value.toFixed(2)) || 0);
  return [
    ...nodes.map(({ color, label, name, x, y }) =>
      [`(${name})`, `{${label}}`, `${number(x)},${number(y)}`, color]
        .filter(Boolean)
        .join(" "),
    ),
    ...edges.map(({ arrows, bend, color, from, hidesTips, label, loop, to }) =>
      [
        `(${nodes[from]!.name})`,
        `${arrows.start ? "<" : ""}-${arrows.end ? ">" : ""}`,
        `(${nodes[to]!.name})`,
        label && `{${label}}`,
        color,
        bend &&
          Math.abs(bend.distance) > 0.005 &&
          `bend ${number(bend.distance)}${bend.weight === 0.5 ? "" : `@${number(bend.weight)}`}`,
        loop && `loop ${number(loop.directionDeg)}/${number(loop.sweepDeg)}`,
        hidesTips && "without tips",
      ]
        .filter(Boolean)
        .join(" "),
    ),
  ];
}

/** A graph and its text, which take turns in changing each other. */
export function createTikzPair(model: GraphModel = createEmptyGraphModel()) {
  let graph = model;
  let document = runTask(createTikzDocumentTask(graph, routeGraph(graph)));
  let nextId = 0;
  const createId = () => `id${nextId++}`;
  return {
    get graph() {
      return graph;
    },
    get document() {
      return document;
    },
    get text() {
      return document.picture.text;
    },
    /** What the text and the graph as it is drawn disagree about. */
    get differences() {
      return findTikzDifferences(document, graph, routeGraph(graph));
    },
    createId,
    draw(next: GraphModel) {
      document = runTask(
        updateTikzDocumentTask(document, next, routeGraph(next)),
      );
      graph = next;
    },
    /** Null for a text that cannot be read, which changes nothing. */
    type(text: string) {
      const { merge } = mergeTikzText(document, text, graph, createId);
      if (!merge) return null;
      let next = merge.model;
      for (let pass = 0; pass < 6; pass += 1) {
        const pinned = pinEdgeShapes(next, merge.shapes, routeGraph(next));
        if (pinned === next) break;
        next = pinned;
      }
      graph = next;
      document = merge.document;
      return merge;
    },
  };
}

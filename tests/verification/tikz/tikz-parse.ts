import { parseTikz } from "@/features/graph-editor/io/tikz/tikz-parse";
import { createVerification } from "../assertions";
import {
  AUTOMATON,
  describePicture,
  FOREACH,
  HANDWRITTEN,
  SCOPES,
} from "@/tests/fixtures/tikz-fixtures";

const { expect, finish } = createVerification("TikZ reading");

const wrap = (body: string, options = "") =>
  `\\begin{tikzpicture}${options && `[${options}]`}\n${body}\n\\end{tikzpicture}\n`;

/** Every position here is the one that LuaLaTeX gives the node. */
const PICTURES: [
  title: string,
  options: string,
  body: string,
  lines: string[],
][] = [
  [
    "a node says its name, place and label in any order",
    "",
    String.raw`\node (a) at (0,0) {A};
\node at (1,0) [draw] (b) {B};
\node (c) [draw] at (2,0) {C};
\node[name=d,at={(3,0)}] {D};
\path (4,0) node[draw] (e) {E} (5,0) node[draw] {F};
\node[draw] at (6,0) {}; % no name and no label
\node [draw] % a comment between the parts
  (g) at (7,0) {G};`,
    [
      "(a) {A} 0,0",
      "(b) {B} 1,0",
      "(c) {C} 2,0",
      "(d) {D} 3,0",
      "(e) {E} 4,0",
      "() {F} 5,0",
      "() {} 6,0",
      "(g) {G} 7,0",
    ],
  ],
  [
    "a text without a frame or a name is no vertex",
    "",
    String.raw`\node[draw] (a) at (0,0) {a};
\node at (0,1) {A title};
\node[draw=none] at (0,2) {Another};`,
    ["(a) {a} 0,0"],
  ],
  [
    "points count once a line uses them",
    "",
    String.raw`\coordinate (p) at (0,0); \coordinate (q) at (1,0); \coordinate (unused) at (2,0);
\draw (p) -- (q);`,
    ["(p) {} 0,0", "(q) {} 1,0", "(p) - (q)"],
  ],
  [
    "right=of a measures from border to border",
    "node distance=1.5cm,every node/.style={circle,draw,minimum size=0.6cm,inner sep=0pt,outer sep=0pt}",
    String.raw`\node (a) at (0,0) {a};
\node (b) [right=of a] {b};
\node (c) [above left=of a] {c};
\node (d) [below right=1cm and 2cm of a] {d};
\node (e) [below=0.5cm of b] {e};
\node (f) [left=2 of a] {f};`,
    [
      "(a) {a} 0,0",
      "(b) {b} 2.1,0",
      "(c) {c} -1.48,1.48",
      "(d) {d} 2.42,-1.42",
      "(e) {e} 2.1,-1.1",
      "(f) {f} -2.6,0",
    ],
  ],
  [
    "on grid measures from center to center",
    "on grid,node distance=1cm and 3cm",
    String.raw`\node[draw] (a) at (0,0) {a};
\node[draw] (b) [right=of a] {b};
\node[draw] (c) [above left=of a] {c};
\node[draw] (d) [below right=1cm and 2cm of a] {d};
\node[draw] (e) [above right=2cm of a] {e};`,
    [
      "(a) {a} 0,0",
      "(b) {b} 3,0",
      "(c) {c} -3,1",
      "(d) {d} 2,-1",
      "(e) {e} 1.41,1.41",
    ],
  ],
  [
    "right of=a is the older way",
    "node distance=2cm",
    String.raw`\node[draw] (a) at (0,0) {a};
\node[draw] (b) [right of=a] {b};
\node[draw] (c) [above left of=a] {c};
\node[draw] (d) [below of=b,node distance=1cm] {d};`,
    ["(a) {a} 0,0", "(b) {b} 2,0", "(c) {c} -1.41,1.41", "(d) {d} 2,-1"],
  ],
  [
    "coordinates come in many forms",
    "x=2cm,y=0.5cm",
    String.raw`\node[draw] (a) at (0,0) {a};
\node[draw] (b) at (30:2cm) {b};
\node[draw] (c) at ($(a)+(1,1)$) {c};
\node[draw] (d) at ($(a)!0.25!(b)$) {d};
\node[draw] (e) at (c -| b) {e};
\node[draw,xshift=1cm,yshift=-5mm] (f) at (a) {f};
\node[draw] (g) at (1cm,2) {g};
\node[draw] (h) at ({sin(30)},{2*3-1}) {h};
\node[draw] (i) at (45:2) {i};
\node[draw] (j) at ([xshift=1cm]a) {j};
\node[draw] (k) at (canvas polar cs:angle=30,radius=2cm) {k};`,
    [
      "(a) {a} 0,0",
      "(b) {b} 1.73,1",
      "(c) {c} 2,0.5",
      "(d) {d} 0.43,0.25",
      "(e) {e} 1.73,0.5",
      "(f) {f} 1,-0.5",
      "(g) {g} 1,1",
      "(h) {h} 1,2.5",
      "(i) {i} 2.83,0.71",
      "(j) {j} 1,0",
      "(k) {k} 1.73,1",
    ],
  ],
  [
    "+ leaves the base of the next step alone and ++ moves it",
    "",
    String.raw`\path (0,0) coordinate (a) -- +(1,0) coordinate (b) -- +(0,1) coordinate (c)
  -- ++(2,0) coordinate (d) -- ++(0,2) coordinate (e);
\draw (a) -- (b) (c) -- (d) (d) -- (e);`,
    [
      "(a) {} 0,0",
      "(b) {} 1,0",
      "(c) {} 0,1",
      "(d) {} 2,0",
      "(e) {} 2,2",
      "(a) - (b)",
      "(c) - (d)",
      "(d) - (e)",
    ],
  ],
  [
    "scopes scale, turn and move what is inside",
    "scale=2",
    String.raw`\node[draw] (a) at (0,0) {a};
\begin{scope}[shift={(3,0)},rotate=90]
  \node[draw] (b) at (1,0) {b};
  \begin{scope}[xscale=-1,yshift=1cm]
    \node[draw] (c) at (1,1) {c};
  \end{scope}
\end{scope}
\begin{scope}[rotate around={45:(1,1)}] \node[draw] (d) at (2,1) {d}; \end{scope}
\node[draw,shift={(1,1)}] (e) at (1,0) {e};
\begin{scope}[xslant=0.5] \node[draw] (f) at (0,2) {f}; \end{scope}
\begin{scope}[cm={1,1,-1,1,(1,0)}] \node[draw] (g) at (1,1) {g}; \end{scope}`,
    [
      "(a) {a} 0,0",
      "(b) {b} 6,2",
      "(c) {c} 2,-2",
      "(d) {d} 3.41,3.41",
      "(e) {e} 3,1",
      "(f) {f} 2,4",
      "(g) {g} 2,4",
    ],
  ],
  [
    "loops write out their body",
    "",
    String.raw`\foreach \x in {1,...,2} \foreach \y [count=\n] in {a,b} \node[draw] (\y\x) at (\x,\n) {$\y_{\x}$};
\foreach \i/\t in {0/p,90/q} { \node[draw] (\t) at (\i:3) {\t}; }
\foreach \i [evaluate=\i as \j using \i*\i] in {1,3,...,5} \node[draw] (s\i) at (\j,-1) {};
\foreach \i [remember=\i as \last (initially 1)] in {3,5} \draw (s\last) -- (s\i);
\foreach \i in {1,...,2} { \pgfmathtruncatemacro{\j}{\i+1} \node[draw] (t\i) at (\i,-2) {\j}; }`,
    [
      "(a1) {$a_{1}$} 1,1",
      "(b1) {$b_{1}$} 1,2",
      "(a2) {$a_{2}$} 2,1",
      "(b2) {$b_{2}$} 2,2",
      "(p) {p} 3,0",
      "(q) {q} 0,3",
      "(s1) {} 1,-1",
      "(s3) {} 9,-1",
      "(s5) {} 25,-1",
      "(t1) {2} 1,-2",
      "(t2) {3} 2,-2",
      "(s1) - (s3)",
      "(s3) - (s5)",
    ],
  ],
  [
    "loops can leave pairs out",
    "",
    String.raw`\foreach \i in {1,...,3} \node[draw] (\i) at (\i,0) {\i};
\foreach \i in {1,...,3} \foreach \j in {1,...,3} { \ifnum\i<\j \draw (\i) to[bend left] (\j); \fi }`,
    [
      "(1) {1} 1,0",
      "(2) {2} 2,0",
      "(3) {3} 3,0",
      "(1) - (2) bend -0.29",
      "(1) - (3) bend -0.58",
      "(2) - (3) bend -0.29",
    ],
  ],
  [
    "macros stand for values and for whole statements",
    "",
    String.raw`\def\r{2} \pgfmathsetmacro{\w}{\r*1.25} \newcommand{\name}{x}
\newcommand{\vertex}[3][draw]{\node[#1] (#2) at (#3) {$#2$};}
\node[draw] (a) at (\r,0) {a}; \node[draw] (b) at (\w,0) {b}; \node[draw] (\name) at (0,0) {};
\vertex{v}{3,3} \vertex[draw=red]{w}{4,3}`,
    [
      "(a) {a} 2,0",
      "(b) {b} 2.5,0",
      "(x) {} 0,0",
      "(v) {$v$} 3,3",
      "(w) {$w$} 4,3 red",
    ],
  ],
  [
    "labels keep math and lose the escapes of TeX",
    "",
    String.raw`\node[draw] (a) at (0,0) {$v_1$}; \node[draw] (b) at (1,0) {50\% \& x\_1};
\node[draw] (c) at (2,0) {{\small c}}; \node[circle,fill,label=above:$d$] (d) at (3,0) {};
\node[draw,label={right:far away}] (e) at (4,0) {}; \node[draw] (f) at (5,0) {\textbf{f}};
\draw (a) -- (b) node[midway,above] {1}; \draw (b) -- node[above]{x~y} (c);
\draw (c) edge["$e$"] (d) (d) to["4"'] (e);`,
    [
      "(a) {$v_1$} 0,0",
      "(b) {50% & x_1} 1,0",
      "(c) {c} 2,0",
      "(d) {$d$} 3,0 black",
      "(e) {far away} 4,0",
      "(f) {f} 5,0",
      "(a) - (b) {1}",
      "(b) - (c) {x y}",
      "(c) - (d) {$e$}",
      "(d) - (e) {4}",
    ],
  ],
  [
    "colors turn into the nearest one of the editor",
    "",
    String.raw`\tikzset{hot/.style={draw=red!70!black,fill=red!20}} \definecolor{sky}{RGB}{190,220,255}
\node[hot] (a) at (0,0) {}; \node[draw,fill=yellow!30] (b) at (1,0) {}; \node[draw=blue] (c) at (2,0) {};
\node[draw,fill=black,text=white] (d) at (3,0) {}; \node[draw,fill=white] (e) at (4,0) {};
\node[draw,fill=sky] (f) at (5,0) {}; \node[draw,fill=green!40] (g) at (6,0) {}; \node[draw,fill=magenta!30] (h) at (7,0) {};
\draw[red] (a) -- (b); \draw[draw=blue!80!black,thick] (b) -- (c); \draw[gray] (c) -- (d);`,
    [
      "(a) {} 0,0 red",
      "(b) {} 1,0 yellow",
      "(c) {} 2,0 blue",
      "(d) {} 3,0 black",
      "(e) {} 4,0",
      "(f) {} 5,0 blue",
      "(g) {} 6,0 green",
      "(h) {} 7,0 pink",
      "(a) - (b) red",
      "(b) - (c) blue",
      "(c) - (d)",
    ],
  ],
  [
    "arrows come from the path, a style or the picture",
    "->,>=stealth,plain/.style={-}",
    String.raw`\foreach \i in {0,...,5} \node[draw] (\i) at (\i,0) {};
\draw (0) -- (1); \draw[<-] (1) -- (2); \draw[-latex] (2) -- (3); \draw[-{Stealth[scale=1.4]}] (3) -- (4);
\draw[plain] (4) -- (5); \draw[<->] (0) to[bend left] (5);`,
    [
      "(0) {} 0,0",
      "(1) {} 1,0",
      "(2) {} 2,0",
      "(3) {} 3,0",
      "(4) {} 4,0",
      "(5) {} 5,0",
      "(0) -> (1)",
      "(1) <- (2)",
      "(2) -> (3)",
      "(3) -> (4)",
      "(4) - (5)",
      "(0) <-> (5) bend -1.44",
    ],
  ],
  [
    "TeX draws the tips of a path on its last line only",
    "",
    String.raw`\foreach \i in {0,...,3} \node[draw] (\i) at (\i,0) {};
\draw[->] (0) -- (1) -- (2) -- (3);
\draw[->] (0) edge[bend left] (1) (1) edge[bend left] (2);`,
    [
      "(0) {} 0,0",
      "(1) {} 1,0",
      "(2) {} 2,0",
      "(3) {} 3,0",
      "(0) -> (1) without tips",
      "(1) -> (2) without tips",
      "(2) -> (3)",
      "(0) -> (1) bend -0.29",
      "(1) -> (2) bend -0.29",
    ],
  ],
  [
    "edges bend by angles, curves and corners",
    "",
    String.raw`\foreach \i in {0,...,3} \node[draw] (\i) at (2*\i,0) {};
\draw (0) to[bend left] (1); \draw (0) to[bend right=45] (1); \draw (1) to[out=30,in=150] (2);
\draw (1) to[bend left=20,looseness=2] (2); \draw (2) .. controls (4.5,1) and (5.5,1) .. (3);
\draw (2) edge[bend right] (3);`,
    [
      "(0) {} 0,0",
      "(1) {} 2,0",
      "(2) {} 4,0",
      "(3) {} 6,0",
      "(0) - (1) bend -0.58",
      "(0) - (1) bend 0.87",
      "(1) - (2) bend -0.58",
      "(1) - (2) bend -0.68",
      "(2) - (3) bend -1.37",
      "(2) - (3) bend 0.58",
    ],
  ],
  [
    "loops of a node point in all directions",
    "",
    String.raw`\node[draw] (a) at (0,0) {}; \node[draw] (b) at (2,0) {}; \node[draw] (c) at (4,0) {};
\draw (a) edge[loop above] (a) (a) edge[loop below] (); \draw (b) to[loop left] (b);
\draw (c) to[out=30,in=60,looseness=8] (c); \path (c) edge[loop,out=200,in=160,min distance=10mm] node {1} (c);`,
    [
      "(a) {} 0,0",
      "(b) {} 2,0",
      "(c) {} 4,0",
      "(a) -> (a) loop 0/30",
      "(a) -> (a) loop 180/30",
      "(b) - (b) loop -90/30",
      "(c) - (c) loop 45/30",
      "(c) - (c) {1} loop -90/40",
    ],
  ],
  [
    "only the slide that is shown counts",
    "",
    String.raw`\node<1->[draw] (a) at (0,0) {a}; \only<2>{\node[draw] (b) at (1,0) {b};}
\uncover<3->{\draw<3-> (a) -- (b);}`,
    ["(a) {a} 0,0", "(b) {b} 1,0", "(a) - (b)"],
  ],
];

for (const [title, options, body, lines] of PICTURES) {
  const picture = parseTikz(wrap(body, options));
  const found = describePicture(picture).join("\n");
  expect(
    picture.problems.length === 0 && found === lines.join("\n"),
    `${title}, but read:\n${found}\n${JSON.stringify(picture.problems)}`,
  );
}

for (const [title, text, nodes, edges] of [
  ["the automaton of the manual", AUTOMATON, 4, 6],
  ["a ring written by loops", FOREACH, 5, 5],
  ["hand-written lines", HANDWRITTEN, 3, 3],
  ["nested scopes and points", SCOPES, 6, 6],
] as const) {
  const picture = parseTikz(text);
  expect(
    picture.problems.length === 0 &&
      picture.nodes.length === nodes &&
      picture.edges.length === edges,
    `${title} should have ${nodes} nodes and ${edges} edges, not ${picture.nodes.length} and ${picture.edges.length}`,
  );
}

const NODES = String.raw`\node[draw] (a) at (0,0) {a};
\node[draw] (b) at (2,0) {b};
\node[draw] (c) at (2,2) {c};
`;

/** Reads a text with marks around what a message is about: `(a) -- (@x@);` */
function readMarked(marked: string) {
  const start = marked.indexOf("@");
  const end = marked.lastIndexOf("@") - 1;
  return { text: marked.replaceAll("@", ""), start, end };
}

const markIn = (text: string, { end, start }: { start: number; end: number }) =>
  `${text.slice(0, start)}@${text.slice(start, end)}@${text.slice(end)}`;

const PROBLEMS: [code: string, detail: string, body: string][] = [
  ["missing-semicolon", "", String.raw`\draw (a) -- (b@)@`],
  [
    "missing-semicolon",
    "",
    String.raw`\draw (a) -- (b@)@
\draw (b) -- (c);`,
  ],
  [
    "missing-semicolon",
    "",
    String.raw`\node (d) at (0,0) {d@}@

% a comment
\draw (b) -- (c);`,
  ],
  ["missing-text", "", String.raw`\@node (d) at (0,0)@;`],
  ["missing-target", "", String.raw`\draw (a) -- @;@`],
  ["missing-target", "", String.raw`\draw (a) to@;@`],
  ["unclosed", "[", String.raw`\draw@[@red (a) -- (b);`],
  ["unclosed", "{", String.raw`\node (d) at (0,0) @{@d;`],
  ["unexpected", "foo", String.raw`\draw (a) @foo@ (b);`],
  ["unexpected", "hello", "@hello@"],
  ["unexpected", "\\drow", String.raw`@\drow@ (a) -- (b);`],
  ["fullwidth", "\uff1b", "\\draw (a) -- (b)@\uff1b@"],
  ["fullwidth", "\uff08", "\\draw @\uff08@a) -- (b);"],
  ["unknown-node", "x", String.raw`\draw (a) -- (@x@);`],
  ["unknown-node", "x", String.raw`\node (d) [right=of @x@] {d};`],
  ["bad-position", "", String.raw`\node (d) @at@ {d};`],
  ["bad-position", "(1,)", String.raw`\node (d) at @(1,)@ {d};`],
  ["missing-end", "scope", String.raw`@\begin{scope}@ \draw (a) -- (b);`],
];

for (const [code, detail, body] of PROBLEMS) {
  const { text, start, end } = readMarked(wrap(NODES + body));
  const [problem] = parseTikz(text).problems;
  expect(
    problem?.code === code &&
      problem.detail === detail &&
      problem.start === start &&
      problem.end === end,
    `${code} should be reported for ${body}, not ${problem && `${problem.code} “${problem.detail}” for ${markIn(text, problem).slice(wrap(NODES).indexOf("\\end") - 1)}`}`,
  );
}

/** What TeX draws and the canvas cannot is left out without complaint. */
const NOTICES: [body: string, lines: string[], notices: string[]][] = [
  [
    String.raw`\draw[help lines] (0,0) grid (2,2);`,
    [],
    [String.raw`not-drawn \draw[help lines] (0,0) grid (2,2);`],
  ],
  [
    String.raw`\node[fit=(a) (b),draw] (box) {};`,
    [],
    [String.raw`not-drawn \node[fit=(a) (b),draw] (box) {};`],
  ],
  [
    String.raw`\draw (current bounding box.south west) rectangle (c);`,
    [],
    [
      String.raw`not-drawn \draw (current bounding box.south west) rectangle (c);`,
    ],
  ],
  [
    String.raw`\begin{pgfonlayer}{background} \fill[red] (a) circle (1); \end{pgfonlayer}`,
    [],
    [String.raw`not-drawn \fill[red] (a) circle (1);`],
  ],
  [
    String.raw`\graph { a -> b };`,
    [],
    [String.raw`not-drawn \graph { a -> b };`],
  ],
  [
    String.raw`\draw (a) -- node {1} node[below] {2} (b);`,
    ["(a) - (b) {1}"],
    ["extra-label node[below] {2}"],
  ],
  [
    String.raw`\draw (a) -- (b); \draw (b) -- (c); \draw[->] (a) -- (c);`,
    ["(a) - (b)", "(b) - (c)", "(a) -> (c)"],
    ["mixed-arrows (a) -- (c)"],
  ],
  [String.raw`\draw (a) -| (c);`, ["(a) - (c)"], ["curve (a) -| (c)"]],
  [
    String.raw`\node[draw] (d) at (4,0) {x_1};`,
    ["(d) {x_1} 4,0"],
    ["label-code x_1"],
  ],
  [
    String.raw`\draw (a) -- (b); \ifdim\pagewidth>9cm \draw (b) -- (c); \fi`,
    ["(a) - (b)"],
    [String.raw`not-drawn \ifdim\pagewidth>9cm \draw (b) -- (c); \fi`],
  ],
];

for (const [body, lines, notices] of NOTICES) {
  const text = wrap(NODES + body);
  const picture = parseTikz(text);
  const found = describePicture(picture).slice(3);
  const told = picture.notices.map(
    ({ code, end, start }) => `${code} ${text.slice(start, end)}`,
  );
  expect(
    picture.problems.length === 0 &&
      found.join("\n") === lines.join("\n") &&
      told.join("\n") === notices.join("\n"),
    `${body} should give ${lines.join(", ") || "nothing"} and tell “${notices.join("”, “")}”, not ${found.join(", ") || "nothing"} and “${told.join("”, “")}” ${JSON.stringify(picture.problems)}`,
  );
}

// Around the picture
{
  const document = String.raw`\documentclass{article}
\tikzset{hot/.style={draw=red}}
\begin{document}
A figure. % \begin{tikzpicture} \node (z) at (0,0) {z}; \end{tikzpicture}
\begin{tikzpicture}
  \node[hot] (a) at (0,0) {a};
\end{tikzpicture}
\begin{tikzpicture}
  \node[draw] (b) at (0,0) {b};
\end{tikzpicture}
\end{document}
`;
  const picture = parseTikz(document);
  expect(
    describePicture(picture).join() === "(a) {a} 0,0 red" &&
      picture.notices.map(({ code }) => code).join() === "second-picture",
    "a whole document should give its first picture, with the styles before it",
  );
  const bare = parseTikz(NODES);
  expect(
    bare.nodes.length === 3 && bare.begin === null,
    "statements without an environment should be read as well",
  );
  for (const text of ["", " \n", "% nothing here\n"]) {
    const empty = parseTikz(text);
    expect(
      empty.nodes.length === 0 && empty.problems.length === 0,
      `${JSON.stringify(text)} should be an empty picture`,
    );
  }
}

// Limits of the graph and of what a loop may write
for (const [title, body, code] of [
  [
    "1,001 nodes",
    String.raw`\foreach \i in {1,...,1001} \node[draw] (\i) at (\i,0) {};`,
    "too-many-nodes",
  ],
  [
    "5,001 edges",
    String.raw`\foreach \i in {1,...,2501} { \draw (a) -- (b); \draw (a) -- (c); }`,
    "too-many-edges",
  ],
  [
    "loops within loops",
    String.raw`\foreach \i in {1,...,1000} \foreach \j in {1,...,1000} \draw (a) -- (b);`,
    "too-large",
  ],
  [
    "a long label",
    String.raw`\node[draw] (d) at (0,0) {${"x".repeat(257)}};`,
    "label-too-long",
  ],
  [
    "an endless loop",
    String.raw`\foreach \i in {1,...,1000000} \draw (a) -- (b);`,
    "too-large",
  ],
] as const) {
  const started = performance.now();
  const { problems } = parseTikz(wrap(NODES + body));
  expect(
    problems.some((problem) => problem.code === code),
    `${title} should be reported as ${code}, not ${JSON.stringify(problems.slice(0, 2))}`,
  );
  expect(
    performance.now() - started < 5000,
    `${title} should be reported without a long wait`,
  );
}

finish();

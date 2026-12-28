import {
  createPositionMover,
  rebaseTikzDraft,
} from "@/features/graph-editor/io/tikz/tikz-draft";
import {
  countLines,
  findSelectedLines,
  findTikzTarget,
  lineAt,
} from "@/features/graph-editor/io/tikz/tikz-lines";
import { createVerification } from "../assertions";
import {
  AUTOMATON,
  createTikzPair,
  FOREACH,
  HANDWRITTEN,
  SCOPES,
} from "@/tests/fixtures/tikz-fixtures";

const { expect, finish } = createVerification("TikZ lines");

for (const [text, lines] of [
  ["", 1],
  ["a", 1],
  ["a\n", 2],
  ["a\nb", 2],
  ["\n\n\n", 4],
] as const)
  expect(
    countLines(text) === lines,
    `${JSON.stringify(text)} should have ${lines} lines, not ${countLines(text)}`,
  );
expect(
  [0, 1, 2, 3, 4].map((position) => lineAt("a\nb\nc", position)).join("") ===
    "00112",
  "a line should end with its line break",
);

/** Each letter is a line. */
const DRAFTS: [
  title: string,
  base: string,
  draft: string,
  next: string,
  result: string,
][] = [
  ["nothing typed", "abcd", "abcd", "aBcd", "aBcd"],
  ["nothing drawn", "abcd", "aBcd", "abcd", "aBcd"],
  ["changes in different lines", "abcd", "aBcd", "abcD", "aBcD"],
  ["changes next to each other", "abcd", "aBcd", "abCd", "aBCd"],
  ["changes in the same line", "abcd", "aXcd", "aYcd", "aXcd"],
  ["the same change", "abcd", "aXcd", "aXcd", "aXcd"],
  ["lines added in different places", "abcd", "aXbcd", "abcYd", "aXbcYd"],
  ["lines added in the same place", "abcd", "abXcd", "abYcd", "abYXcd"],
  ["the same line added", "abcd", "abXcd", "abXcd", "abXcd"],
  ["a line added at the end", "abcd", "aBcd", "abcdE", "aBcdE"],
  ["a line that only the drawing removes", "abcd", "aBcd", "abd", "aBd"],
  ["a typed line that the drawing removes", "abcd", "aBcd", "acd", "aBcd"],
  ["a removed line that the drawing changes", "abcd", "acd", "aBcd", "acd"],
  ["everything typed anew", "abcd", "wxyz", "abcD", "wxyz"],
  ["everything drawn anew", "abcd", "aBcd", "wxyz", "wByz"],
  [
    "shortened draft with shared lines",
    "abcdefghi",
    "XcdeY",
    "abCdEFghi",
    "XCdEY",
  ],
  ["reordered lines with tied matches", "abcd", "badc", "ABCd", "Badc"],
  ["repeated lines on both sides", "aaaabb", "baaaa", "acdab", "bacda"],
  [
    "repeated lines inside unchanged ends",
    "xabacbay",
    "xcbabaay",
    "xAbAcBay",
    "xcbABaay",
  ],
];
const lines = (letters: string) => [...letters].join("\n");
for (const [title, base, draft, next, result] of DRAFTS) {
  const found = rebaseTikzDraft(lines(base), lines(draft), lines(next));
  expect(
    found === lines(result),
    `${title} should give ${result}, not ${found.replaceAll("\n", "")}`,
  );
}

const unique = Array.from({ length: 2000 }, (_, i) => `node ${i}`);
// Exercise the ordered and the repeated-line cases at the comparison limit.
for (const base of [unique, unique.with(1300, unique[600]!)]) {
  const draft = base.with(0, "first").with(base.length - 1, "last");
  const next = base
    .with(0, "ignored")
    .with(1000, "moved")
    .with(base.length - 1, "ignored");
  expect(
    rebaseTikzDraft(base.join("\n"), draft.join("\n"), next.join("\n")) ===
      draft.with(1000, "moved").join("\n"),
    "at the comparison limit, unchanged statements keep distant edits independent",
  );
}

{
  // Texts too long to compare line by line still keep what was typed.
  const write = (mark: string) =>
    Array.from({ length: 2_500 }, (_, line) => `${mark} ${line}`).join("\n");
  const ends = (middle: string) => `first\n${middle}\nlast`;
  const started = performance.now();
  const found = rebaseTikzDraft(
    ends(write("old")),
    ends(write("typed")),
    ends(write("drawn")).replace("first", "changed"),
  );
  expect(
    found === `changed\n${write("typed")}\nlast` &&
      performance.now() - started < 1_000,
    "a long draft should stay as it was typed",
  );
}

{
  const move = createPositionMover("one two three", "one 2 and three");
  expect(
    [0, 4, 5, 7, 13].map(move).join() === "0,4,5,9,15",
    `positions should move with the text around them: ${[0, 4, 5, 7, 13].map(move).join()}`,
  );
}

function selectedLines(
  text: string,
  selection: { nodes?: string[]; edges?: string[] },
  typed = text,
) {
  const pair = createTikzPair();
  pair.type(text);
  const { edges, nodes } = pair.graph;
  const labelOf = (id: string) => nodes.find((node) => node.id === id)!.label;
  return findSelectedLines(
    pair.document,
    {
      nodeIds: nodes
        .filter(({ label }) => selection.nodes?.includes(label))
        .map(({ id }) => id),
      edgeIds: edges
        .filter(({ source, target }) =>
          selection.edges?.includes(`${labelOf(source)}${labelOf(target)}`),
        )
        .map(({ id }) => id),
    },
    typed,
  )
    .map(({ first, last }) => `${first}-${last}`)
    .join();
}

const LONG = String.raw`\begin{tikzpicture}
  \node[draw,
    fill=red] (x) at (0,0) {x};

  \node[draw] (y)
    at (2,0) {y};
  \draw (x) -- (y);
\end{tikzpicture}
`;

for (const [title, found, expected] of [
  ["nothing", selectedLines(AUTOMATON, {}), ""],
  ["a node", selectedLines(AUTOMATON, { nodes: ["$q_2$"] }), "3-3"],
  [
    "nodes apart from each other",
    selectedLines(AUTOMATON, { nodes: ["$q_0$", "$q_3$"] }),
    "1-1,4-4",
  ],
  [
    "neighbouring nodes",
    selectedLines(AUTOMATON, { nodes: ["$q_1$", "$q_2$"] }),
    "2-3",
  ],
  [
    "an edge in the middle of a path",
    selectedLines(AUTOMATON, { edges: ["$q_1$$q_1$"] }),
    "10-10",
  ],
  [
    "a node with its edges",
    selectedLines(AUTOMATON, {
      nodes: ["$q_3$"],
      edges: ["$q_1$$q_3$", "$q_2$$q_3$"],
    }),
    "4-4,9-9,11-11",
  ],
  [
    "one of two nodes in a line",
    selectedLines(HANDWRITTEN, { nodes: ["b"] }),
    "2-2",
  ],
  ["a node over two lines", selectedLines(LONG, { nodes: ["x"] }), "1-2"],
  [
    "nodes with an empty line between them",
    selectedLines(LONG, { nodes: ["x", "y"] }),
    "1-2,4-5",
  ],
  [
    "a node below a line that is being typed",
    selectedLines(
      LONG,
      { nodes: ["y"], edges: ["xy"] },
      LONG.replace("{x};", "{x};\n  \\node (z"),
    ),
    "5-7",
  ],
])
  expect(
    found === expected,
    `${title} should mark the lines ${expected || "of nothing"}, not ${found}`,
  );

// A caret addresses an element, even if several share a line or a statement.
for (const [text, positions] of [
  [
    LONG,
    [
      ["  \\node", "node", 0],
      ["fill=red", "node", 0],
      ["(2,0)", "node", 1],
      ["--", "edge", 0],
    ],
  ],
  [
    HANDWRITTEN,
    [
      ["(a) at", "node", 0],
      [" \\node[fill=yellow", "node", 0],
      ["fill=yellow", "node", 1],
      ["% KEEP", null],
      ["grid", null],
    ],
  ],
  [
    AUTOMATON,
    [
      ["loop above", "edge", 3],
      ["loop below", "edge", 5],
      ["\\path", null],
    ],
  ],
  [
    SCOPES,
    [
      ["{b} (q)", "edge", 1],
      ["{s}", "node", 3],
      ["{t}", "node", 4],
    ],
  ],
  [
    FOREACH,
    [
      ["\\foreach", null],
      ["thick", null],
    ],
  ],
] as const) {
  const pair = createTikzPair();
  pair.type(text);
  for (const [token, kind, index] of positions) {
    const position = text.indexOf(token);
    const target = findTikzTarget(pair.document, position);
    expect(
      position >= 0 &&
        (kind === null
          ? target === null
          : kind === "node"
            ? target?.kind === kind &&
              target.nodeId === pair.document.nodeIds[index]
            : target?.kind === kind &&
              target.edgeId === pair.document.edgeIds[index]),
      "caret on " + token + " should identify only its own element",
    );
  }
}

finish();

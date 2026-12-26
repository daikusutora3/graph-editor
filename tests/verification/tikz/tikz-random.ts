import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { reduceGraphIntent } from "@/features/graph-editor/core/graph/graph-reducer";
import type {
  GraphColor,
  GraphIntent,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import { createVerification } from "../assertions";
import {
  AUTOMATON,
  createTikzPair,
  FOREACH,
  HANDWRITTEN,
  SCOPES,
} from "@/tests/fixtures/tikz-fixtures";

/*
 * Draws and types at random, always the same way. Whatever happens, the text
 * and the graph have to agree, and lines of the author have to survive.
 */
const { expect, finish } = createVerification("TikZ at random");

const GAMES = 60;
const STEPS = 25;
const STARTS = ["", AUTOMATON, FOREACH, HANDWRITTEN, SCOPES];

let seed = 20_261;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
};
const pick = <T>(items: readonly T[]) =>
  items[Math.floor(random() * items.length)]!;
const between = (low: number, high: number) =>
  Math.round(low + random() * (high - low));

const LABELS =
  "|1|2|A|x_1|$x_1$|50%|a b|\u6771\u4eac|\\alpha|{x}|$5|a$b$c|#|~^|v0|C:D,E|[z]".split(
    "|",
  );
const COLORS = "white paper black red yellow blue green pink".split(
  " ",
) as GraphColor[];

let nextId = 0;

/** Something a person could do on the canvas; null if there is nothing for it. */
const DRAWN: ((graph: GraphModel) => GraphIntent | null)[] = [
  () => ({
    type: "add-node",
    input: {
      id: `drawn ${nextId++}`,
      label: random() < 0.5 ? pick(LABELS) : undefined,
      x: between(-200, 600),
      y: between(-100, 500),
    },
  }),
  ({ nodes, settings }) =>
    nodes.length === 0
      ? null
      : {
          type: "add-edge",
          input: {
            id: `drawn ${nextId++}`,
            source: pick(nodes).id,
            target: pick(nodes).id,
            weight: settings.weighted ? "1" : undefined,
          },
        },
  ({ nodes }) => {
    if (nodes.length === 0) return null;
    const { id, x, y } = pick(nodes);
    const place = { x: x + between(-100, 100), y: y + between(-100, 100) };
    return { type: "move-nodes", label: "Move", after: { [id]: place } };
  },
  ({ nodes }) =>
    nodes.length === 0
      ? null
      : {
          type: "update-node",
          nodeId: pick(nodes).id,
          patch: { label: pick(LABELS) },
        },
  ({ nodes }) =>
    nodes.length === 0
      ? null
      : {
          type: "set-nodes-color",
          nodeIds: [pick(nodes).id],
          color: pick(COLORS),
        },
  ({ edges }) =>
    edges.length === 0
      ? null
      : {
          type: "set-edges-color",
          edgeIds: [pick(edges).id],
          color: pick(COLORS),
        },
  ({ edges }) =>
    edges.length === 0
      ? null
      : {
          type: "update-edge",
          edgeId: pick(edges).id,
          patch: { label: random() < 0.3 ? undefined : pick(LABELS) },
        },
  ({ edges }) => {
    if (edges.length === 0) return null;
    const { id, source, target } = pick(edges);
    const routing =
      source === target
        ? {
            loopDirectionDeg: between(-180, 180),
            loopSweepDeg: between(20, 180),
          }
        : { bowPx: between(-180, 180), bowT: between(5, 95) / 100 };
    return {
      type: "update-edge",
      edgeId: id,
      patch: { routing: random() < 0.3 ? undefined : routing },
    };
  },
  ({ edges, nodes }) =>
    edges.length === 0
      ? null
      : {
          type: "update-edge",
          edgeId: pick(edges).id,
          patch: { target: pick(nodes).id },
        },
  ({ edges }) =>
    edges.length === 0
      ? null
      : { type: "reverse-edges", edgeIds: [pick(edges).id] },
  ({ edges }) =>
    edges.length === 0
      ? null
      : {
          type: "delete-selection",
          selection: { nodeIds: [], edgeIds: [pick(edges).id] },
        },
  ({ nodes }) =>
    nodes.length === 0
      ? null
      : {
          type: "delete-selection",
          selection: { nodeIds: [pick(nodes).id], edgeIds: [] },
        },
  ({ settings }) =>
    pick<GraphIntent>([
      {
        type: "update-settings",
        patch: { directed: !settings.directed },
      },
      { type: "update-settings", patch: { weighted: !settings.weighted } },
      {
        type: "update-settings",
        patch: { showNodeLabels: !settings.showNodeLabels },
      },
      { type: "update-settings", patch: { arrowScale: pick([0.6, 1, 2]) } },
      {
        type: "update-settings",
        patch: { autoEdgeRouting: !settings.autoEdgeRouting },
      },
    ]),
];

const PIECES =
  "\\|{|}|[|]|(|)|;|,|%|$|--|\n|\\draw|\\node| at | to |9.5|-|\\foreach|node|\\begin{scope}|\\end{scope}|/.style|\u3042|\uff1b|#".split(
    "|",
  );
const CONNECTORS = [
  "--",
  "|-",
  "edge",
  "to[bend left]",
  "to[out=30,in=150]",
  "to[bend right=20,looseness=1.3]",
  ".. controls +(1,1) and +(0,1) ..",
];

type Pair = ReturnType<typeof createTikzPair>;

/** A slip of the fingers. */
function misspell({ text }: Pair) {
  const at = between(0, text.length);
  return random() < 0.5
    ? text.slice(0, at) + pick(PIECES) + text.slice(at)
    : text.slice(0, at) + text.slice(at + between(1, 6));
}

/** Something a person could do in the text. */
const TYPED: ((pair: Pair) => string)[] = [
  ({ text }) => {
    const numbers = [...text.matchAll(/-?\d+(?:\.\d+)?/g)];
    if (numbers.length === 0) return text;
    const { 0: number, index } = pick(numbers);
    const other = Number(number) + between(-200, 200) / 100;
    return (
      text.slice(0, index) +
      String(Math.round(other * 100) / 100) +
      text.slice(index + number.length)
    );
  },
  ({ text }) => {
    const lines = text.split("\n");
    const [from, to] = [pick([...lines.keys()]), pick([...lines.keys()])];
    [lines[from], lines[to]] = [lines[to]!, lines[from]!];
    return lines.join("\n");
  },
  ({ document: { picture }, text }) => {
    if (picture.statements.length === 0) return text;
    const { end, start } = pick(picture.statements);
    return random() < 0.5
      ? text.slice(0, start) + text.slice(end)
      : `${text.slice(0, end)}\n${text.slice(start, end)}${text.slice(end)}`;
  },
  ({ document: { picture }, text }) => {
    const names = picture.nodes.flatMap(({ name }) => name || []);
    const last = picture.statements.at(-1);
    if (names.length === 0 || !last) return text;
    const edge = `\\draw${pick(["", "[->]", "[red,dashed]", "[<-]"])} (${pick(names)}) ${pick(CONNECTORS)}${pick(["", " node {5}"])} (${pick(names)});`;
    return `${text.slice(0, last.end)}\n  ${edge}${text.slice(last.end)}`;
  },
];

const counts = { drawn: 0, typed: 0, refused: 0 };

function play(game: number) {
  const start = STARTS[game % STARTS.length]!;
  const pair = createTikzPair(
    createEmptyGraphModel({
      directed: random() < 0.5,
      weighted: random() < 0.5,
    }),
  );
  if (start) pair.type(start);
  let isMisspelt = false;
  for (let step = 0; step < STEPS; step += 1) {
    const { graph, text } = pair;
    const isTyped = random() < 0.4;
    let action = "";
    if (isTyped) {
      const isSlip = random() < 0.3;
      const next = isSlip ? misspell(pair) : pick(TYPED)(pair);
      action = `typing\n${next}`;
      if (pair.type(next)) {
        counts.typed += 1;
        isMisspelt ||= isSlip;
      } else {
        counts.refused += 1;
        if (pair.graph !== graph || pair.text !== text)
          return `a refused text changed something after ${action}`;
      }
    } else {
      const intent = pick(DRAWN)(graph);
      if (!intent) continue;
      action = JSON.stringify(intent);
      const { generated, picture } = pair.document;
      pair.draw(reduceGraphIntent(graph, intent));
      counts.drawn += 1;
      if (!isMisspelt) {
        // What the author wrote stays, except for what is deleted.
        const lost = picture.statements
          .filter(({ edges, nodes }) => nodes.length + edges.length === 0)
          .map(({ end, start: from }) => text.slice(from, end))
          .concat(intent.type === "delete-selection" ? [] : "% KEEP")
          .filter((part) => text.includes(part) && !pair.text.includes(part));
        if (lost.length > 0 || (pair.document.generated && !generated))
          return `${action} lost ${lost.join(", ") || "the text"}:\n${text}\n->\n${pair.text}`;
      }
    }
    const { document, differences } = pair;
    if (document.picture.problems.length > 0 || !differences.isEmpty)
      return `text and graph disagree after ${action}\n${text}\n->\n${pair.text}`;
    serializeGraphModel(pair.graph);
  }
  return null;
}

for (let game = 0; game < GAMES; game += 1) {
  const failure = play(game);
  expect(failure === null, `game ${game}: ${failure}`);
}
expect(
  counts.drawn > 500 && counts.typed > 200 && counts.refused > 20,
  `the games should draw, type and make mistakes: ${JSON.stringify(counts)}`,
);

finish();

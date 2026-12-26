import { fitsDirection } from "../tikz-graph";
import type { TikzEdge, TikzStatement } from "../tikz-picture";
import type { SourceRange } from "../tikz-source";
import type { PatchContext } from "./context";
import { optionsOf, optionText } from "./options";
import { finish } from "./finish";
import { refersTo, shadowedNodes } from "./names";
import { formatPaperPoint, indentAt, isInOptions } from "./format";
import { definitionOf, writeInsertions } from "./insertions";
import { removeStatements } from "./removals";

/** Statements whose parts cannot change on their own as they are written. */
export function statementsToSplit(ctx: PatchContext) {
  const { nodes, edges, lostNodes, lostEdges } = ctx.differences;
  const { directed } = ctx.model.settings;
  const { statements } = ctx.picture;
  const unused = ctx.unusedPoints;
  const split = new Set<number>();
  statements.forEach((statement, index) => {
    const isLoop = statement.expansion !== null;
    // The name of a text along an edge cannot leave that edge.
    const separate = statement.nodes.filter(
      (node) => isLoop || ctx.picture.nodes[node]!.source,
    );
    const size = separate.length + statement.edges.length;
    if (size === 0 || (size === 1 && !isLoop)) return;
    const isLost =
      statement.nodes.every((node) => lostNodes.has(node)) &&
      statement.edges.every((edge) => lostEdges.has(edge));
    if (isLost) return;
    const nodeNeeds = (node: number) => {
      const difference = nodes.get(node);
      const { source, isPoint } = ctx.picture.nodes[node]!;
      if (lostNodes.has(node) || unused.has(node)) return true;
      if (!difference) return false;
      return (
        !source ||
        isPoint ||
        (difference.position &&
          node !== mainNode(statement) &&
          !source.position &&
          !source.placement)
      );
    };
    const edgeNeeds = (edge: number) => {
      const difference = edges.get(edge);
      const written = ctx.picture.edges[edge]!;
      const { source } = written;
      if (lostEdges.has(edge)) return true;
      if (!difference) return false;
      // The lines of a path share its color and its two arrow tips.
      return (
        !source ||
        difference.ends ||
        (source.kind !== "edge" &&
          (difference.color ||
            (difference.arrows && directed && !fitsDirection(written, true))))
      );
    };
    if (statement.nodes.some(nodeNeeds) || statement.edges.some(edgeNeeds))
      split.add(index);
  });
  for (const index of shadowedNodes(ctx)) {
    const { statement } = ctx.picture.nodes[index]!;
    if (statements[statement]!.expansion !== null) split.add(statement);
  }
  return split;
}

export function splitStatement(ctx: PatchContext, index: number) {
  const statement = ctx.picture.statements[index]!;
  const indent = indentAt(ctx, statement.start);
  const lines =
    statement.expansion !== null
      ? statement.expansion
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      : singleStatements(ctx, statement);
  ctx.edits.push({
    start: statement.start,
    end: statement.end,
    text: lines.join(`\n${indent}`),
  });
}

/** The parts of a path, each as a statement of its own. */
function singleStatements(ctx: PatchContext, statement: TikzStatement) {
  const names = new Map(
    statement.nodes.map((index) => {
      const { name, label } = ctx.picture.nodes[index]!;
      return [index, name || ctx.nextName(label)];
    }),
  );
  const nameInPath = (index: number) =>
    names.get(index) ?? ctx.picture.nodes[index]!.name;
  const slice = (range: SourceRange) => ctx.text.slice(range.start, range.end);
  const nodes = statement.nodes.flatMap((index) => {
    const node = ctx.picture.nodes[index]!;
    const { source } = node;
    // The name of a text along an edge moves with that text.
    if (!source) return [];
    const options = optionText(
      optionsOf(source.lists)
        .filter(({ key }) => key !== "name" && key !== "at")
        .map(slice),
    );
    const position = source.placement
      ? ""
      : ` at ${formatPaperPoint(ctx, node, source)}`;
    return [
      node.isPoint
        ? `\\coordinate${options} (${nameInPath(index)})${position};`
        : `\\node${options} (${nameInPath(index)})${position} {${source.label && !isInOptions(source) ? slice(source.label) : ""}};`,
    ];
  });
  const edges = statement.edges.map((index) => {
    const edge = ctx.picture.edges[index]!;
    const source = edge.source!;
    const isNode = statement.command === "node";
    const command = isNode ? "path" : statement.command;
    const options = isNode ? "" : optionText(pathOptions(ctx, statement, edge));
    const point = (range: SourceRange, node: number) =>
      refersTo(ctx, range, nameInPath(node))
        ? slice(range)
        : `(${nameInPath(node)})`;
    const parts = [
      point(source.from, edge.from),
      `${slice(source.connector)}${optionText(optionsOf(source.lists).map(slice))}`,
      ...source.labels.map(slice),
      point(source.to, edge.to),
    ];
    return `\\${command}${options} ${parts.join(" ")};`;
  });
  return [...nodes, ...edges];
}

/** Edges move behind the nodes they now lead to, which TikZ must know. */
export function statementsToMove(ctx: PatchContext) {
  const moves = new Map<number, number>();
  for (const [index, { ends }] of ctx.differences.edges) {
    if (!ends) continue;
    const edge = ctx.edgesById.get(ctx.document.edgeIds[index]!)!;
    const after = definitionOf(ctx, edge);
    const { statement } = ctx.picture.edges[index]!;
    if (after > statement) moves.set(statement, after);
  }
  return moves;
}

export function moveStatements(
  ctx: PatchContext,
  moves: ReadonlyMap<number, number>,
) {
  const { statements } = ctx.picture;
  const { nodeIds, edgeIds } = ctx.document;
  const moved = [...moves].map(([index, after]) => ({
    after,
    statement: statements[index]!,
  }));
  writeInsertions(
    ctx,
    moved.map(({ after, statement: { start, end } }) => ({
      after,
      text: ctx.text.slice(start, end),
      apart: false,
    })),
  );
  removeStatements(
    ctx,
    moved.map(({ statement }) => statement),
  );
  const order = statements.flatMap((statement, index) =>
    moves.has(index)
      ? []
      : [
          statement,
          ...moved
            .filter(({ after }) => after === index)
            .map(({ statement: next }) => next),
        ],
  );
  return finish(
    ctx,
    order.flatMap(({ nodes }) => nodes.map((node) => nodeIds[node]!)),
    order.flatMap(({ edges }) => edges.map((edge) => edgeIds[edge]!)),
  );
}

/** On its own, an edge would show the tips that its path left out. */
function pathOptions(
  ctx: PatchContext,
  statement: TikzStatement,
  edge: TikzEdge,
) {
  const tips =
    edge.hidesTips && !ctx.model.settings.directed
      ? edge.arrowOption?.leaf
      : null;
  return optionsOf(statement.lists)
    .filter(({ start }) => start !== tips?.start)
    .map(({ start, end }) => ctx.text.slice(start, end));
}

function mainNode(statement: TikzStatement) {
  return statement.command === "node" || statement.command === "coordinate"
    ? statement.nodes[0]
    : undefined;
}

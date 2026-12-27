import type { GraphEdge, NodeId, EdgeId } from "../../../core/graph/model";
import { indentAt, lineEnd } from "../tikz-source";
import type { PatchContext } from "./context";
import { nodeStatement, edgeStatement } from "./format";

type Insertion = {
  /** The statement it follows; -1 stands for the start of the body. */
  after: number;
  text: string;
  /** Set apart from the statement before it by a blank line. */
  apart: boolean;
};

type NewElement = Insertion & { kind: "nodes" | "edges"; id: string };

/** The last statement that an edge's two nodes are or will be written in. */
export function definitionOf(
  ctx: PatchContext,
  { source, target }: GraphEdge,
  lastNode: number,
) {
  const { lostNodes } = ctx.differences;
  const statement = (id: NodeId) => {
    const index = ctx.pictureIndexes.get(id);
    return index === undefined || lostNodes.has(index)
      ? lastNode
      : ctx.picture.nodes[index]!.statement;
  };
  return Math.max(statement(source), statement(target));
}

export function lastStatementWith(ctx: PatchContext, kind: "nodes" | "edges") {
  const { lostNodes, lostEdges } = ctx.differences;
  return ctx.picture.statements.findLastIndex(
    (statement) =>
      statement[kind].length > 0 &&
      (statement.nodes.some((node) => !lostNodes.has(node)) ||
        statement.edges.some((edge) => !lostEdges.has(edge))),
  );
}

export function insertElements(ctx: PatchContext, lastNode: number) {
  const { newNodes, newEdges } = ctx.differences;
  const { statements } = ctx.picture;
  const lastEdge = lastStatementWith(ctx, "edges");
  const nodeFrame = statements[lastNode]?.frame ?? ctx.picture.frame;

  const nodes = newNodes.map((node): NewElement => {
    const name = ctx.names.get(node.id)!;
    return {
      after: lastNode,
      text: nodeStatement(ctx, node, name, nodeFrame),
      kind: "nodes",
      id: node.id,
      apart: false,
    };
  });
  const edges = newEdges.map((edge): NewElement => {
    const after = Math.max(lastEdge, definitionOf(ctx, edge, lastNode));
    const frame = statements[after]?.frame ?? ctx.picture.frame;
    return {
      after,
      text: edgeStatement(ctx, edge, frame),
      kind: "edges",
      id: edge.id,
      apart: lastEdge < 0,
    };
  });
  const inserted = writeInsertions(ctx, [...nodes, ...edges]);
  // Follow the same insertion order for the IDs as for the text.
  const nodeIds: NodeId[] = [];
  const edgeIds: EdgeId[] = [];
  const append = (after: number) => {
    for (const item of inserted.get(after) ?? [])
      (item.kind === "nodes" ? nodeIds : edgeIds).push(item.id);
  };
  append(-1);
  statements.forEach((statement, index) => {
    for (const node of statement.nodes)
      if (!ctx.differences.lostNodes.has(node))
        nodeIds.push(ctx.document.nodeIds[node]!);
    for (const edge of statement.edges)
      if (!ctx.differences.lostEdges.has(edge))
        edgeIds.push(ctx.document.edgeIds[edge]!);
    append(index);
  });
  return { nodeIds, edgeIds };
}

export function writeInsertions<T extends Insertion>(
  ctx: PatchContext,
  insertions: readonly T[],
) {
  const { text, picture } = ctx;
  const byPlace = new Map<number, T[]>();
  for (const insertion of insertions) {
    const group = byPlace.get(insertion.after);
    if (group) group.push(insertion);
    else byPlace.set(insertion.after, [insertion]);
  }
  for (const [after, group] of byPlace) {
    const statement = picture.statements[after];
    if (!statement) {
      writeAtStart(ctx, group);
      continue;
    }
    const indent = indentAt(text, statement.start);
    const stop = lineEnd(text, statement.end);
    const rest = text.slice(statement.end, stop);
    const isLast = /^\s*(?:%.*)?$/.test(rest);
    const at = isLast ? stop : statement.end;
    const lines = insertionLines(group, indent, true);
    ctx.edits.push({
      start: at,
      end: at,
      text: `${lines}${isLast ? "" : `\n${indent}`}`,
    });
  }
  return byPlace;
}

function insertionLines(
  group: readonly Insertion[],
  indent: string,
  separateFirst: boolean,
) {
  return group
    .map(({ text: line, apart }, index) => {
      const isApart =
        apart && (index > 0 ? !group[index - 1]!.apart : separateFirst);
      return `${isApart ? "\n" : ""}\n${indent}${line}`;
    })
    .join("");
}

/** Puts the first statements after the definitions of the body. */
function writeAtStart(ctx: PatchContext, group: readonly Insertion[]) {
  const { text, picture } = ctx;
  const { body, definitionsEnd, begin } = picture;
  const at =
    definitionsEnd === null ? body.start : lineEnd(text, definitionsEnd);
  const indent = begin
    ? `${indentAt(text, begin.start)}  `
    : indentAt(text, body.start);
  const lines = insertionLines(group, indent, false);
  const isClosing = begin !== null && /^\s*\\end/.test(text.slice(at));
  const isInline = isClosing && !text.slice(at).startsWith("\n");
  ctx.edits.push({
    start: at,
    end: at,
    text: `${definitionsEnd === null ? "" : "\n"}${lines}${isInline ? "\n" : ""}`,
  });
}

import type { GraphEdge } from "../../../core/graph/model";
import { lineEnd } from "../tikz-source";
import type { PatchContext } from "./context";
import { nodeStatement, edgeStatement, indentAt } from "./format";

type Insertion = {
  /** The statement it follows; -1 stands for the start of the body. */
  after: number;
  text: string;
  /** Set apart from the statement before it by a blank line. */
  apart: boolean;
};

export type NewElement = Insertion & { id: string };

/** The last statement that an edge's two nodes are or will be written in. */
export function definitionOf(ctx: PatchContext, { source, target }: GraphEdge) {
  const { lostNodes } = ctx.differences;
  return Math.max(
    ...[source, target].map((id) => {
      const index = ctx.pictureIndexes.get(id);
      return index === undefined || lostNodes.has(index)
        ? lastStatementWith(ctx, "nodes")
        : ctx.picture.nodes[index]!.statement;
    }),
  );
}

function lastStatementWith(ctx: PatchContext, kind: "nodes" | "edges") {
  const { lostNodes, lostEdges } = ctx.differences;
  return ctx.picture.statements.findLastIndex(
    (statement) =>
      statement[kind].length > 0 &&
      (statement.nodes.some((node) => !lostNodes.has(node)) ||
        statement.edges.some((edge) => !lostEdges.has(edge))),
  );
}

export function insertElements(ctx: PatchContext) {
  const { newNodes, newEdges } = ctx.differences;
  const { statements } = ctx.picture;
  const lastNode = lastStatementWith(ctx, "nodes");
  const lastEdge = lastStatementWith(ctx, "edges");

  const nodes = newNodes.map((node): NewElement => {
    const name = ctx.names.get(node.id)!;
    const frame = statements[lastNode]?.frame ?? ctx.picture.frame;
    return {
      after: lastNode,
      text: nodeStatement(ctx, node, name, frame),
      id: node.id,
      apart: false,
    };
  });
  const edges = newEdges.map((edge): NewElement => {
    const after = Math.max(lastEdge, definitionOf(ctx, edge));
    const frame = statements[after]?.frame ?? ctx.picture.frame;
    return {
      after,
      text: edgeStatement(ctx, edge, frame),
      id: edge.id,
      apart: lastEdge < 0,
    };
  });
  writeInsertions(ctx, [...nodes, ...edges]);
  return { nodes, edges };
}

export function writeInsertions(
  ctx: PatchContext,
  insertions: readonly Insertion[],
) {
  const { text, picture } = ctx;
  const byPlace = new Map<number, Insertion[]>();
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
    const indent = indentAt(ctx, statement.start);
    const stop = lineEnd(text, statement.end);
    const rest = text.slice(statement.end, stop);
    const isLast = /^\s*(?:%.*)?$/.test(rest);
    const at = isLast ? stop : statement.end;
    const lines = group.map(({ text: line, apart }, index) => {
      const isApart = apart && !group[index - 1]?.apart;
      return `${isApart ? "\n" : ""}\n${indent}${line}`;
    });
    ctx.edits.push({
      start: at,
      end: at,
      text: `${lines.join("")}${isLast ? "" : `\n${indent}`}`,
    });
  }
}

/** Puts the first statements after the definitions of the body. */
function writeAtStart(ctx: PatchContext, group: readonly Insertion[]) {
  const { text, picture } = ctx;
  const { body, definitionsEnd, begin } = picture;
  const at =
    definitionsEnd === null ? body.start : lineEnd(text, definitionsEnd);
  const indent = begin
    ? `${indentAt(ctx, begin.start)}  `
    : indentAt(ctx, body.start);
  const lines = group.map(({ text: line, apart }, index) => {
    const isApart = apart && index > 0 && !group[index - 1]!.apart;
    return `${isApart ? "\n" : ""}\n${indent}${line}`;
  });
  const isClosing = begin !== null && /^\s*\\end/.test(text.slice(at));
  const isInline = isClosing && !text.slice(at).startsWith("\n");
  ctx.edits.push({
    start: at,
    end: at,
    text: `${definitionsEnd === null ? "" : "\n"}${lines.join("")}${isInline ? "\n" : ""}`,
  });
}

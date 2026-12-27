import type { TikzDocument } from "./tikz-document";
import type { PatchContext } from "./patch/context";
import { flushLists } from "./patch/options";
import { finish } from "./patch/finish";
import {
  statementsToSplit,
  splitStatement,
  statementsToMove,
  moveStatements,
} from "./patch/statements";
import { shadowedNodes, renameNode, planNames } from "./patch/names";
import { patchNode, patchEdge } from "./patch/elements";
import { patchArrows } from "./patch/arrows";
import { insertElements, lastStatementWith } from "./patch/insertions";
import { removeElements } from "./patch/removals";

/**
 * One round of bringing a text in line with a graph by changing only what
 * differs. Returns null when the result cannot be read back as expected.
 */
export function applyTikzPatch(ctx: PatchContext): TikzDocument | null {
  const shadowed = shadowedNodes(ctx);
  const split = statementsToSplit(ctx, shadowed);
  if (split.size > 0) {
    for (const index of split) splitStatement(ctx, index);
    const next = finish(ctx, ctx.document.nodeIds, ctx.document.edgeIds);
    if (!next) return null;
    const sameNames = ctx.picture.nodes.every(
      ({ name }, index) => !name || next.picture.nodes[index]!.name === name,
    );
    return sameNames ? next : null;
  }
  if (shadowed.size > 0) {
    for (const index of shadowed) {
      const { label } = ctx.picture.nodes[index]!;
      renameNode(ctx, index, ctx.nextName(label), true);
    }
    return finish(ctx, ctx.document.nodeIds, ctx.document.edgeIds);
  }
  const lastNode = lastStatementWith(ctx, "nodes");
  const moves = statementsToMove(ctx, lastNode);
  if (moves.size > 0) return moveStatements(ctx, moves);

  planNames(ctx);
  patchArrows(ctx);
  for (const [index, difference] of ctx.differences.nodes)
    patchNode(ctx, index, difference);
  for (const [index, difference] of ctx.differences.edges)
    patchEdge(ctx, index, difference);
  const { nodeIds, edgeIds } = insertElements(ctx, lastNode);
  removeElements(ctx);
  flushLists(ctx);
  return finish(ctx, nodeIds, edgeIds);
}

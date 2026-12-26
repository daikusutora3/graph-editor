import type { GraphModel } from "../../core/graph/model";
import type { TikzDifferences, TikzDocument } from "./tikz-document";
import type { EdgeRoutes } from "./tikz-graph";
import { type PatchOptions, PatchContext } from "./patch/context";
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
import { type NewElement, insertElements } from "./patch/insertions";
import { removeElements } from "./patch/removals";

/**
 * One round of bringing a text in line with a graph by changing only what
 * differs. Returns null when the result cannot be read back as expected.
 */
export class TikzPatch {
  private readonly context: PatchContext;

  constructor(
    document: TikzDocument,
    model: GraphModel,
    routes: EdgeRoutes,
    differences: TikzDifferences,
    options: PatchOptions = {},
  ) {
    this.context = new PatchContext(
      document,
      model,
      routes,
      differences,
      options,
    );
  }

  apply(): TikzDocument | null {
    const ctx = this.context;
    const split = statementsToSplit(ctx);
    if (split.size > 0) {
      for (const index of split) splitStatement(ctx, index);
      const next = finish(ctx, ctx.document.nodeIds, ctx.document.edgeIds);
      return next && this.hasSameNames(next) ? next : null;
    }
    const shadowed = shadowedNodes(ctx);
    if (shadowed.size > 0) {
      for (const index of shadowed) {
        const { label } = ctx.picture.nodes[index]!;
        renameNode(ctx, index, ctx.nextName(label), true);
      }
      return finish(ctx, ctx.document.nodeIds, ctx.document.edgeIds);
    }
    const moves = statementsToMove(ctx);
    if (moves.size > 0) return moveStatements(ctx, moves);

    planNames(ctx);
    patchArrows(ctx);
    for (const [index, difference] of ctx.differences.nodes)
      patchNode(ctx, index, difference);
    for (const [index, difference] of ctx.differences.edges)
      patchEdge(ctx, index, difference);
    const insertions = insertElements(ctx);
    removeElements(ctx);
    flushLists(ctx);
    const order = (
      kind: "nodes" | "edges",
      ids: readonly string[],
      lost: ReadonlySet<number>,
      added: readonly NewElement[],
    ) => {
      const at = (index: number) =>
        added.filter(({ after }) => after === index).map(({ id }) => id);
      return [
        ...at(-1),
        ...ctx.picture.statements.flatMap((statement, index) => [
          ...statement[kind]
            .filter((element) => !lost.has(element))
            .map((element) => ids[element]!),
          ...at(index),
        ]),
      ];
    };
    return finish(
      ctx,
      order(
        "nodes",
        ctx.document.nodeIds,
        ctx.differences.lostNodes,
        insertions.nodes,
      ),
      order(
        "edges",
        ctx.document.edgeIds,
        ctx.differences.lostEdges,
        insertions.edges,
      ),
    );
  }

  private hasSameNames({ picture }: TikzDocument) {
    return this.context.picture.nodes.every(
      ({ name }, index) => !name || picture.nodes[index]!.name === name,
    );
  }
}

export type { PatchOptions } from "./patch/context";
export { definitionEdit } from "./patch/finish";

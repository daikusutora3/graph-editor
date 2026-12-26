import { applyFrame, type TikzPoint } from "../tikz-coordinates";
import type { OptionList } from "../tikz-picture";
import { commandEnd, findClosing, skipTrivia, wordEnd } from "../tikz-source";
import type { Source, Scope, PathPoint, Connector, EdgeDraft } from "./types";
import type { ParseContext } from "./context";
import { STATEMENT_COMMANDS, ownOptions, nextStatement } from "./syntax";
import {
  connectorEnd,
  readConnector,
  readEdgeTarget,
  readNodeText,
} from "./path-parts";
import { readPoint } from "./points";
import { addNode, lastRun, addEdges } from "./elements";

const LABEL_POSITION =
  /^(?:midway|pos|near start|near end|very near start|very near end|at start|at end|sloped)$/;

function connectPoints(
  connector: Connector,
  from: PathPoint,
  to: PathPoint,
): EdgeDraft {
  const { controls, fromTarget } = connector;
  if (!controls || !fromTarget) return { ...connector, from, to };
  const [first, { x, y }] = controls;
  return {
    ...connector,
    from,
    to,
    controls: [first, { x: to.x + x, y: to.y + y }],
  };
}

export function readPath(
  ctx: ParseContext,
  source: Source,
  start: number,
  nameEnd: number,
  command: string,
  end: number,
  scope: Scope,
): number {
  const { text } = source;
  const id =
    source.loop ??
    ctx.addStatement({
      start,
      end: nameEnd,
      command,
      head: nameEnd,
      plain: true,
      frame: scope.frame,
    });
  const statement = ctx.statements[id]!;
  const detached = source.loop !== null;
  const lists: OptionList[] = [];
  const drafts: EdgeDraft[] = [];
  const origin = applyFrame(scope.frame, { x: 0, y: 0 });
  let point: PathPoint = {
    ...origin,
    node: null,
    range: { start: nameEnd, end: nameEnd },
  };
  /** What `+` and `++` count from; a point after `+` leaves it alone. */
  let base: TikzPoint = origin;
  let pending: Connector | null = null;
  let undrawn = false;
  let index = nameEnd;
  let previousEnd = nameEnd;

  const finish = (stop: number) => {
    if (!detached) {
      statement.end = stop;
      statement.lists = lists;
    }
    addEdges(ctx, source, id, command, ownOptions(lists), drafts, scope);
    if (undrawn) {
      ctx.diagnostics.noticeAt(source, "not-drawn", { start, end: stop });
      if (!detached) statement.plain = false;
    }
    return stop;
  };
  const readInlineNode = (from: number, coordinate: boolean) => {
    const node = readNodeText(ctx, source, from, end, coordinate);
    if (!node) return null;
    const isLabel =
      !coordinate &&
      (pending !== null ||
        (drafts.length > 0 &&
          !node.position &&
          ownOptions(node.lists).some((option) =>
            LABEL_POSITION.test(option.key),
          )));
    if (isLabel) (pending ?? drafts.at(-1)!).labels.push(node);
    else {
      const added = addNode(ctx, source, id, node, point, scope, coordinate);
      if (added === null) undrawn = true;
      else if (!node.position) point.node = added;
    }
    return node.range.end;
  };

  if (command === "node" || command === "coordinate") {
    const next = readInlineNode(nameEnd, command === "coordinate");
    if (next === null) return nextStatement(source, nameEnd, end);
    index = previousEnd = next;
  }

  while (true) {
    index = skipTrivia(text, index, end);
    if (index >= end) {
      ctx.diagnostics.failAt(source, "missing-semicolon", {
        start: Math.max(start, previousEnd - 1),
        end: previousEnd,
      });
      return finish(end);
    }
    const character = text[index]!;
    if (character === ";") {
      if (pending) {
        ctx.diagnostics.failAt(source, "missing-target", {
          start: index,
          end: index + 1,
        });
        return nextStatement(source, index, end);
      }
      return finish(index + 1);
    }
    if (character === "[") {
      const close = findClosing(text, index + 1, "]", end);
      if (close < 0) {
        ctx.diagnostics.failAt(
          source,
          "unclosed",
          { start: index, end: index + 1 },
          "[",
        );
        return end;
      }
      lists.push(ctx.readList(source, index + 1, close));
      index = previousEnd = close + 1;
      continue;
    }
    if (character === "(" || character === "+") {
      const next = readPoint(ctx, source, index, end, scope, point, base);
      if (!next) return nextStatement(source, index, end);
      if (pending) {
        drafts.push(connectPoints(pending, point, next.point));
        pending = null;
      }
      point = next.point;
      if (!next.isAside) base = point;
      index = previousEnd = next.end;
      continue;
    }
    const connector = readConnector(ctx, source, index, end, scope, base);
    if (connector === "failed") return nextStatement(source, index, end);
    if (connector) {
      if (connector.kind !== "edge") {
        pending = connector;
        index = previousEnd = connectorEnd(connector);
        continue;
      }
      const next = readEdgeTarget(
        ctx,
        source,
        connector,
        end,
        scope,
        point,
        base,
      );
      if (!next) return nextStatement(source, index, end);
      drafts.push(connectPoints(connector, point, next.point));
      index = previousEnd = next.end;
      continue;
    }
    if (character === "\\") {
      const next = commandEnd(text, index);
      const name = text.slice(index + 1, next);
      if (STATEMENT_COMMANDS.has(name)) {
        ctx.diagnostics.failAt(source, "missing-semicolon", {
          start: Math.max(start, previousEnd - 1),
          end: previousEnd,
        });
        finish(previousEnd);
        return index;
      }
    }
    const wordStop = wordEnd(text, index);
    const word = text.slice(index, wordStop);
    if (word === "node" || word === "coordinate") {
      const next = readInlineNode(wordStop, word === "coordinate");
      if (next === null) return nextStatement(source, index, end);
      index = previousEnd = next;
      continue;
    }
    if (word === "cycle") {
      const run = lastRun(ctx, drafts);
      // A border of a node ends a line, so there is nothing left to close.
      if (run.length < 2) undrawn = true;
      else if (pending)
        drafts.push(
          connectPoints(pending, point, {
            ...run[0]!.from,
            range: { start: index, end: wordStop },
          }),
        );
      pending = null;
      if (!detached) statement.plain = false;
      index = previousEnd = wordStop;
      continue;
    }
    if (
      character === "\\" ||
      /^(?:rectangle|circle|ellipse|arc|grid|plot|parabola|bend|sin|cos|svg|pic|let|foreach|child|graph|graphs|decorate|pattern)$/.test(
        word,
      )
    ) {
      // A shape or a macro the canvas has no counterpart for.
      undrawn = true;
      const semicolon = findClosing(text, index, ";", end);
      if (semicolon < 0) {
        ctx.diagnostics.failAtEnd(source, index, end);
        return finish(end);
      }
      pending = null;
      index = previousEnd = semicolon;
      continue;
    }
    ctx.diagnostics.failUnexpected(source, index, end);
    return nextStatement(source, index, end);
  }
}

import type { SelectionState, SelectionTarget } from "../../core/view/types";
import type { TikzDocument } from "./tikz-document";
import { createPositionMover } from "./tikz-draft";
import type { TikzEdge, TikzNode, TikzPicture } from "./tikz-picture";
import type { SourceRange } from "./tikz-source";

/** Lines counted from 0, with the last one included. */
export type LineRange = { first: number; last: number };

export function countLines(text: string) {
  return lineAt(text, text.length) + 1;
}

export function lineAt(text: string, position: number) {
  let line = 0;
  for (
    let index = text.indexOf("\n");
    index >= 0 && index < position;
    index = text.indexOf("\n", index + 1)
  )
    line += 1;
  return line;
}

/**
 * The lines that write the selected elements, in order. `text` can be ahead of
 * the document by what is being typed.
 */
export function findSelectedLines(
  { picture, nodeIds, edgeIds }: TikzDocument,
  selection: SelectionState,
  text: string,
): LineRange[] {
  const nodes = new Set(selection.nodeIds);
  const edges = new Set(selection.edgeIds);
  if (nodes.size + edges.size === 0) return [];
  const move = createPositionMover(picture.text, text);
  const ranges = [
    ...picture.nodes
      .filter((_, index) => nodes.has(nodeIds[index]!))
      .map((node) => nodeRange(picture, node)),
    ...picture.edges
      .filter((_, index) => edges.has(edgeIds[index]!))
      .map((edge) => edgeRange(picture, edge)),
  ].sort((a, b) => a.start - b.start);

  const lines: LineRange[] = [];
  let [line, from] = [0, 0];
  for (const range of ranges) {
    const start = Math.max(from, move(range.start));
    line += lineAt(text.slice(from, start), start - from);
    from = start;
    const last = line + lineAt(text.slice(start, move(range.end)), Infinity);
    const before = lines.at(-1);
    if (before && line <= before.last + 1)
      before.last = Math.max(before.last, last);
    else lines.push({ first: line, last });
  }
  return lines;
}

/** The element under the caret. Don't guess when a loop or a joint owns it. */
export function findTikzTarget(
  { picture, nodeIds, edgeIds }: TikzDocument,
  position: number,
): SelectionTarget | null {
  const { text, statements } = picture;
  // Home and vertical motion often land in the indent before the command.
  if (text[position - 1] !== ";")
    while (text[position] === " " || text[position] === "\t") position++;
  const contains = ({ start, end }: SourceRange) =>
    start <= position && position < end;
  const statement =
    statements.find(contains) ??
    (text[position - 1] === ";"
      ? statements.find(({ end }) => end === position)
      : null);
  if (!statement) return null;
  const { nodes, edges } = statement;
  const single = nodes.length + edges.length === 1;
  let target: SelectionTarget | null = null;
  for (const index of nodes) {
    if (!single && !contains(nodeRange(picture, picture.nodes[index]!)))
      continue;
    if (target) return null;
    target = { kind: "node", nodeId: nodeIds[index]! };
  }
  for (const index of edges) {
    if (!single && !contains(edgeRange(picture, picture.edges[index]!)))
      continue;
    if (target) return null;
    target = { kind: "edge", edgeId: edgeIds[index]! };
  }
  return target;
}

/** A node on a path is only a part of its statement. */
function nodeRange(
  { statements }: TikzPicture,
  { source, statement }: TikzNode,
): SourceRange {
  const whole = statements[statement]!;
  if (!source || whole.nodes.length + whole.edges.length < 2) return whole;
  const { head, label, name, position } = source;
  return {
    start: head,
    end: Math.max(head, ...[label, name, position].map((at) => at?.end ?? 0)),
  };
}

function edgeRange(
  { statements }: TikzPicture,
  { source, statement }: TikzEdge,
): SourceRange {
  const whole = statements[statement]!;
  if (!source || whole.nodes.length + whole.edges.length < 2) return whole;
  const { connector, from, kind, to } = source;
  // An `edge` starts where its path does, which can be many lines above it.
  return { start: kind === "edge" ? connector.start : from.start, end: to.end };
}

import type { NodeId } from "../../../core/graph/model";
import { shownNodeLabel } from "../tikz-graph";
import type { SourceRange } from "../tikz-source";
import { isNodeName } from "../tikz-write";
import type { PatchContext } from "./context";

export function refersTo(
  ctx: PatchContext,
  { start, end }: SourceRange,
  name: string,
) {
  const point = ctx.text.slice(start, end).replace(/^\(|\)$/g, "");
  return point.split(".")[0]!.trim() === name;
}

export function nameOf(ctx: PatchContext, id: NodeId) {
  const known = ctx.names.get(id);
  if (known !== undefined) return known;
  const index = ctx.pictureIndexes.get(id)!;
  const { name, label, source } = ctx.picture.nodes[index]!;
  if (name) return name;
  // A node that nothing referred to so far gets its name now.
  const added = ctx.nextName(label);
  ctx.names.set(id, added);
  if (source) {
    const at = source.lists[0] ? source.lists[0].range.end + 1 : source.head;
    ctx.edits.push({ start: at, end: at, text: ` (${added})` });
  }
  return added;
}

/** Nodes that an edge is to lead to, but whose name a later node took. */
export function shadowedNodes(ctx: PatchContext) {
  const { edges, newEdges } = ctx.differences;
  const turned = [...edges]
    .filter(([, { ends }]) => ends)
    .map(([index]) => ctx.edgesById.get(ctx.document.edgeIds[index]!)!);
  return new Set(
    [...newEdges, ...turned]
      .flatMap(({ source, target }) => [source, target])
      .flatMap((id) => ctx.pictureIndexes.get(id) ?? [])
      .filter((index) => ctx.picture.nodes[index]!.isShadowed),
  );
}

/** Changes a node's name and the edges that lead to it, as they are now. */
export function renameNode(
  ctx: PatchContext,
  node: number,
  name: string,
  withRewritten = false,
) {
  const { edges, nodes } = ctx.picture;
  const { name: old, source: written } = nodes[node]!;
  if (!written?.name) return;
  ctx.edits.push({ ...written.name, text: name });
  edges.forEach(({ source, from, to }, index) => {
    const isRewritten =
      ctx.differences.lostEdges.has(index) ||
      ctx.differences.edges.get(index)?.ends;
    if (!source || (isRewritten && !withRewritten)) return;
    for (const [range, end] of [
      [source.from, from],
      [source.to, to],
    ] as const) {
      if (end !== node || !refersTo(ctx, range, old)) continue;
      const start = ctx.text.indexOf(old, range.start + 1);
      ctx.edits.push({ start, end: start + old.length, text: name });
    }
  });
}

/** Lets names follow labels, as long as every use of them is in view. */
export function planNames(ctx: PatchContext) {
  if (!ctx.options.keepNames) planRenames(ctx);
  for (const node of ctx.differences.newNodes)
    ctx.names.set(node.id, ctx.nextName(shownNodeLabel(node, ctx.model)));
}

function planRenames(ctx: PatchContext) {
  const { nodes } = ctx.differences;
  const wanted = new Map<number, string>();
  for (const [index, { label }] of nodes) {
    const written = ctx.picture.nodes[index]!;
    if (!label || !written.name || written.name !== written.label) continue;
    const next = shownNodeLabel(
      ctx.nodesById.get(ctx.document.nodeIds[index]!)!,
      ctx.model,
    );
    if (isNodeName(next) && next !== written.name) wanted.set(index, next);
  }
  if (wanted.size === 0) return;

  const elsewhere = textOutsideReferences(ctx);
  const inLoops = new Set(
    ctx.picture.edges.flatMap(({ source, from, to }) =>
      source ? [] : [from, to],
    ),
  );
  for (const index of wanted.keys()) {
    const { name, source } = ctx.picture.nodes[index]!;
    if (
      !source?.name ||
      inLoops.has(index) ||
      referencePattern(name).test(elsewhere)
    )
      wanted.delete(index);
  }
  // A name can move on only if its new place is or becomes free.
  for (let isStable = false; !isStable;) {
    isStable = true;
    const taken = new Set(ctx.picture.names.keys());
    for (const index of wanted.keys())
      taken.delete(ctx.picture.nodes[index]!.name);
    for (const [index, name] of wanted) {
      if (taken.has(name)) {
        wanted.delete(index);
        isStable = false;
        break;
      }
      taken.add(name);
    }
  }
  for (const [index, name] of wanted) {
    ctx.takenNames.add(name);
    ctx.names.set(ctx.document.nodeIds[index]!, name);
    renameNode(ctx, index, name);
  }
}

/** Every part of the body in which a node could be named unnoticed. */
function textOutsideReferences(ctx: PatchContext) {
  const parts: string[] = [];
  const add = (range: SourceRange | null) =>
    range && parts.push(ctx.text.slice(range.start, range.end));
  for (const statement of ctx.picture.statements) {
    if (statement.expansion !== null) parts.push(statement.expansion);
    else if (!statement.plain) add(statement);
    else {
      for (const { range } of statement.lists) add(range);
      for (const index of statement.nodes) {
        const { source } = ctx.picture.nodes[index]!;
        add(source?.position ?? null);
        for (const { range } of source?.lists ?? []) add(range);
      }
      for (const index of statement.edges) {
        const { source } = ctx.picture.edges[index]!;
        if (source?.kind === "curve") add(source.connector);
        for (const { range } of source?.lists ?? []) add(range);
      }
    }
  }
  return parts.join("\n");
}

/** Finds a node's name in parentheses, or after `of`. */
export function referencePattern(name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?:\\(|\\|-|-\\|)\\s*${escaped}\\s*(?:[.)]|\\|-|-\\|)|\\bof\\s*=?\\s*${escaped}(?![A-Za-z0-9])`,
  );
}

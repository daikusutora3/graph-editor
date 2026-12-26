import type { TikzDocument } from "../tikz-document";

export class StatementTemplates {
  private commonNode: string[] | undefined;
  private commonEdge: string[] | undefined;
  private commonLabel: string | undefined;

  constructor(
    private readonly picture: TikzDocument["picture"],
    private readonly ownStyle: boolean,
  ) {}
  get nodeTemplate(): string[] {
    return (this.commonNode ??= this.usual(this.picture.nodes) ?? [
      "ge vertex",
    ]);
  }

  get edgeTemplate(): string[] {
    return (this.commonEdge ??= this.usual(this.picture.edges) ?? [
      "draw",
      "line",
      "ge edge",
    ]);
  }

  private usual(elements: readonly { template: string[] | null }[]) {
    return this.ownStyle
      ? undefined
      : mostCommon(
          elements.flatMap(({ template }) => (template ? [template] : [])),
        );
  }

  get labelPrefix(): string {
    return (this.commonLabel ??=
      (this.ownStyle
        ? undefined
        : mostCommon(
            this.picture.edges.flatMap(({ source }) => {
              if (!source?.label) return [];
              const { node, content } = source.label;
              const prefix = this.picture.text.slice(
                node.start,
                content.start - 1,
              );
              return /^node[^("]*$/.test(prefix) ? [[prefix.trimEnd()]] : [];
            }),
          )?.[0]) ?? "node[ge label]");
  }
}

function mostCommon(lists: readonly string[][]): string[] | undefined {
  const counts = new Map<string, { list: string[]; count: number }>();
  for (const list of lists) {
    const key = JSON.stringify(list);
    const known = counts.get(key);
    if (known) known.count += 1;
    else counts.set(key, { list, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.list;
}

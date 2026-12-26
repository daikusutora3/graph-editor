import { shownNodeColor } from "../tikz-graph";
import type { OptionList } from "../tikz-picture";
import type { TikzOption } from "../tikz-source";
import type { PatchContext } from "./context";

export type ListEdit = {
  list: OptionList | null;
  head: number;
  remove: Set<TikzOption>;
  add: string[];
};

export const optionsOf = (lists: readonly OptionList[]) =>
  lists.flatMap((list) => list.options);

export function optionText(options: readonly string[]) {
  return options.length > 0 ? `[${options.join(",")}]` : "";
}

export function changeColor(
  ctx: PatchContext,
  lists: readonly OptionList[],
  head: number,
  old: readonly TikzOption[],
  color: ReturnType<typeof shownNodeColor>,
  isColored: boolean,
  reset: string,
  write: (color: string) => string,
  needsStroke: boolean,
  target?: OptionList | null,
) {
  if (color) {
    changeOptions(ctx, lists, head, old, [write(color)], target);
    return;
  }
  // `draw=red` also draws the line, so a bare `draw` takes its place.
  const isStroked =
    needsStroke && old.some(({ key, value }) => key === "draw" && value);
  const added = isStroked ? ["draw"] : [];
  if (old.length === 0 && isColored) added.push(reset);
  changeOptions(ctx, lists, head, old, added, target);
}

/** Swaps keys for others; new ones go where the first old one was. */
export function changeOptions(
  ctx: PatchContext,
  lists: readonly OptionList[],
  head: number,
  remove: readonly TikzOption[],
  add: readonly string[],
  target: OptionList | null = lists.at(-1) ?? null,
) {
  const edit = (list: OptionList | null) => {
    const key = list ? `list ${list.range.start}` : `head ${head}`;
    const known = ctx.listEdits.get(key);
    if (known) return known;
    const created: ListEdit = { list, head, remove: new Set(), add: [] };
    ctx.listEdits.set(key, created);
    return created;
  };
  let place: ListEdit | null = null;
  for (const option of remove) {
    const list = lists.find(({ options }) => options.includes(option));
    if (!list) continue;
    const change = edit(list);
    change.remove.add(option);
    place ??= change;
  }
  if (add.length === 0) return;
  place ??= edit(target);
  for (const option of add)
    if (!place.add.includes(option)) place.add.push(option);
}

export function flushLists(ctx: PatchContext) {
  for (const { list, head, remove, add } of ctx.listEdits.values()) {
    const text = add.join(",");
    if (!list || list.options.length === 0) {
      const [start, end] = list
        ? [list.range.start - 1, list.range.end + 1]
        : [head, head];
      // Options come before anything else that is new in the same place.
      ctx.edits.unshift({ start, end, text: optionText(add) });
      continue;
    }
    const { options, range } = list;
    if (remove.size === options.length && !text) {
      const isSpaced = ctx.text.startsWith(" [", range.start - 2);
      ctx.edits.push({
        start: range.start - (isSpaced ? 2 : 1),
        end: range.end + 1,
        text: "",
      });
      continue;
    }
    let isPlaced = text === "";
    for (let first = 0; first < options.length; first += 1) {
      if (!remove.has(options[first]!)) continue;
      let last = first;
      while (options[last + 1] && remove.has(options[last + 1]!)) last += 1;
      const start = options[first]!.start;
      const end = options[last]!.end;
      if (!isPlaced) ctx.edits.push({ start, end, text });
      else if (first > 0)
        ctx.edits.push({ start: options[first - 1]!.end, end, text: "" });
      else
        ctx.edits.push({
          start,
          end: options[last + 1]?.start ?? end,
          text: "",
        });
      isPlaced = true;
      first = last;
    }
    if (!isPlaced) {
      const { end } = options.at(-1)!;
      ctx.edits.push({ start: end, end, text: `,${text}` });
    }
  }
}

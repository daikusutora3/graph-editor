/** Beyond this many line pairs, one block of changed lines has to do. */
const MAX_COMPARED_PAIRS = 4_000_000;

/**
 * Carries a change of the graph over into a text that is being edited. Both
 * texts started as `base`; a line that both changed stays as it was typed.
 */
export function rebaseTikzDraft(base: string, draft: string, next: string) {
  if (draft === base) return next;
  if (next === base) return draft;
  const old = base.split("\n");
  const typed = lineChanges(old, draft.split("\n"));
  const drawn = lineChanges(old, next.split("\n"));
  const lines: string[] = [];
  for (let index = 0; index <= old.length; index += 1) {
    const [added, own] = [drawn.added.get(index), typed.added.get(index)];
    if (added && added.join("\n") !== own?.join("\n")) lines.push(...added);
    if (own) lines.push(...own);
    if (index === old.length) break;
    const changes = typed.changed.has(index) ? typed : drawn;
    const line = changes.changed.has(index)
      ? changes.changed.get(index)!
      : old[index]!;
    if (line !== null) lines.push(line);
  }
  return lines.join("\n");
}

/** What became of each old line, and the lines put in front of it. */
function lineChanges(old: readonly string[], next: readonly string[]) {
  const changed = new Map<number, string | null>();
  const added = new Map<number, string[]>();
  const matches = matchLines(old, next);
  let [start, from] = [0, 0];
  const closeBlock = (end: number, to: number) => {
    const count = end - start;
    for (let index = 0; index < count; index += 1)
      changed.set(
        start + index,
        from + index < to ? next[from + index]! : null,
      );
    if (to - from > count) added.set(end, next.slice(from + count, to));
  };
  matches.forEach((match, index) => {
    if (match < 0) return;
    closeBlock(index, match);
    [start, from] = [index + 1, match + 1];
  });
  closeBlock(old.length, next.length);
  return { changed, added };
}

// Most edits keep the order of the unchanged statements. If every shared
// line has a unique partner and the pairs are in order, all of them belong
// to the longest common subsequence. Index only the shorter text.
function matchInOrder(
  old: readonly string[],
  next: readonly string[],
  start: number,
  kept: number,
  matches: number[],
) {
  const [shorter, longer] =
    old.length <= next.length ? [old, next] : [next, old];
  const positions = new Map<string, number>();
  for (let i = start; i < shorter.length - kept; i++) {
    const line = shorter[i]!;
    positions.set(line, positions.has(line) ? -1 : i);
  }
  let previous = -1;
  for (let i = start; i < longer.length - kept; i++) {
    const position = positions.get(longer[i]!);
    if (position === undefined) continue;
    if (position <= previous) return false;
    if (shorter === old) matches[position] = i;
    else matches[i] = position;
    previous = position;
  }
  return true;
}

/** For each old line, the index of the same line in the new text, or -1. */
function matchLines(old: readonly string[], next: readonly string[]) {
  const matches = old.map(() => -1);
  const limit = Math.min(old.length, next.length);
  let start = 0;
  while (start < limit && old[start] === next[start]) {
    matches[start] = start;
    start += 1;
  }
  let kept = 0;
  while (
    kept < limit - start &&
    old[old.length - 1 - kept] === next[next.length - 1 - kept]
  ) {
    kept += 1;
    matches[old.length - kept] = next.length - kept;
  }
  const rows = old.length - kept - start;
  const columns = next.length - kept - start;
  if (rows === 0 || columns === 0 || rows * columns > MAX_COMPARED_PAIRS)
    return matches;
  if (matchInOrder(old, next, start, kept, matches)) return matches;
  matches.fill(-1, start, start + rows);

  // One row holds the LCS lengths. The pair limit bounds the shorter side
  // (and therefore any length) to 2,000. For traceback, a mismatch needs
  // just one bit: skip the new line only if that gives a strictly longer LCS.
  const lengths = new Uint16Array(columns + 1);
  const skipNew = new Uint8Array(Math.ceil((rows * columns) / 8));
  for (let row = rows - 1; row >= 0; row -= 1) {
    const line = old[start + row];
    let diagonal = 0;
    for (let column = columns - 1; column >= 0; column -= 1) {
      const below = lengths[column]!;
      if (line === next[start + column]) {
        lengths[column] = diagonal + 1;
      } else if (lengths[column + 1]! > below) {
        lengths[column] = lengths[column + 1]!;
        const at = row * columns + column;
        skipNew[at >> 3]! |= 1 << (at & 7);
      }
      diagonal = below;
    }
  }
  for (let row = 0, column = 0; row < rows && column < columns;) {
    const at = row * columns + column;
    if (old[start + row] === next[start + column]) {
      matches[start + row] = start + column;
      row += 1;
      column += 1;
    } else if (skipNew[at >> 3]! & (1 << (at & 7))) column += 1;
    else row += 1;
  }
  return matches;
}

/** The part of the old text that an edit replaced. */
export function changedRange(old: string, next: string): [number, number] {
  if (old === next) return [old.length, old.length];
  const limit = Math.min(old.length, next.length);
  let start = 0;
  while (start < limit && old.charCodeAt(start) === next.charCodeAt(start))
    start += 1;
  let kept = 0;
  while (
    kept < limit - start &&
    old.charCodeAt(old.length - 1 - kept) ===
      next.charCodeAt(next.length - 1 - kept)
  )
    kept += 1;
  return [start, old.length - kept];
}

/** Tells where positions of the old text end up after a change around them. */
export function createPositionMover(
  old: string,
  next: string,
  [start, end] = changedRange(old, next),
) {
  const shift = next.length - old.length;
  return (position: number) =>
    position <= start
      ? position
      : position >= end
        ? position + shift
        : Math.min(position, end + shift);
}

/** Positions in the TikZ text, `end` exclusive. */
export type SourceRange = { start: number; end: number };

export type TextEdit = SourceRange & { text: string };

export type TikzOption = SourceRange & {
  key: string;
  /** Without the braces around it, or null for a key on its own. */
  value: string | null;
  /** Where `value` sits in the text; the key itself when there is none. */
  valueRange: SourceRange;
  /** Not in the document itself: a style argument or a loop body. */
  detached: boolean;
};

const PERCENT = 37;
const BACKSLASH = 92;
const OPEN_BRACE = 123;
const CLOSE_BRACE = 125;
const QUOTE = 34;

function isSpace(code: number) {
  return code === 32 || (code >= 9 && code <= 13) || code === 0xa0;
}

function isLetter(code: number) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/** The next index that holds neither a space nor a TeX comment. */
export function skipTrivia(text: string, from: number, end = text.length) {
  let index = from;
  while (index < end) {
    const code = text.charCodeAt(index);
    if (code === PERCENT) index = lineEnd(text, index, end);
    else if (isSpace(code)) index += 1;
    else break;
  }
  return Math.min(index, end);
}

export function lineStart(text: string, index: number) {
  return text.lastIndexOf("\n", index - 1) + 1;
}

export function indentAt(text: string, index: number) {
  return /^[ \t]*/.exec(text.slice(lineStart(text, index), index))![0];
}

export function lineEnd(text: string, index: number, end = text.length) {
  const newline = text.indexOf("\n", index);
  return newline < 0 || newline > end ? end : newline;
}

/**
 * The index of the `close` that ends a bracket opened just before `from`, or -1.
 * As in TeX, brackets inside braces do not count.
 */
export function findClosing(
  text: string,
  from: number,
  close: string,
  end = text.length,
) {
  const closeCode = close.charCodeAt(0);
  let depth = 0;
  for (let index = from; index < end; index += 1) {
    const code = text.charCodeAt(index);
    if (code === closeCode && depth === 0) return index;
    if (code === BACKSLASH) index += 1;
    else if (code === PERCENT) index = lineEnd(text, index, end);
    else if (code === OPEN_BRACE) depth += 1;
    else if (code === CLOSE_BRACE) {
      if (depth === 0) return -1;
      depth -= 1;
    }
  }
  return -1;
}

/** The end of the command name that starts at the backslash at `index`. */
export function commandEnd(text: string, index: number) {
  let end = index + 1;
  while (isLetter(text.charCodeAt(end))) end += 1;
  return end === index + 1 ? Math.min(text.length, index + 2) : end;
}

/** The end of a run of letters, such as the `node` in `node[above]`. */
export function wordEnd(text: string, index: number) {
  let end = index;
  while (isLetter(text.charCodeAt(end))) end += 1;
  return end;
}

export function trimRange(text: string, range: SourceRange): SourceRange {
  const start = skipTrivia(text, range.start, range.end);
  let end = range.end;
  while (end > start && isSpace(text.charCodeAt(end - 1))) end -= 1;
  return { start, end };
}

/** Removes comments and joins lines, as TeX does while reading. */
export function plainSource(text: string) {
  return text
    .replace(/(^|[^\\])%[^\n]*(?:\n[ \t]*|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits at a separator that stands outside braces, quotes and comments. */
export function splitRange(
  text: string,
  range: SourceRange,
  separator: string,
): SourceRange[] {
  const separatorCode = separator.charCodeAt(0);
  const parts: SourceRange[] = [];
  let start = range.start;
  let depth = 0;
  let quoted = false;
  for (let index = range.start; index < range.end; index += 1) {
    const code = text.charCodeAt(index);
    if (code === BACKSLASH) index += 1;
    else if (code === PERCENT) index = lineEnd(text, index, range.end);
    else if (code === OPEN_BRACE) depth += 1;
    else if (code === CLOSE_BRACE) depth -= 1;
    else if (depth > 0) continue;
    else if (code === QUOTE) quoted = !quoted;
    else if (code === separatorCode && !quoted) {
      parts.push({ start, end: index });
      start = index + 1;
    }
  }
  parts.push({ start, end: range.end });
  return parts;
}

/** The keys and values between the brackets of an option list. */
export function readOptions(
  text: string,
  range: SourceRange,
  detached = false,
): TikzOption[] {
  return splitRange(text, range, ",").flatMap((part) => {
    const option = trimRange(text, part);
    return option.end > option.start
      ? [readOption(text, option, detached)]
      : [];
  });
}

function readOption(
  text: string,
  range: SourceRange,
  detached: boolean,
): TikzOption {
  const { end: equals } = splitRange(text, range, "=")[0]!;
  const key = plainSource(text.slice(range.start, equals)).replace(
    /^\/tikz\//,
    "",
  );
  if (equals === range.end)
    return { ...range, key, value: null, valueRange: range, detached };
  let valueRange = trimRange(text, { start: equals + 1, end: range.end });
  if (
    text.charCodeAt(valueRange.start) === OPEN_BRACE &&
    findClosing(text, valueRange.start + 1, "}", valueRange.end) ===
      valueRange.end - 1
  )
    valueRange = { start: valueRange.start + 1, end: valueRange.end - 1 };
  return {
    ...range,
    key,
    value: plainSource(text.slice(valueRange.start, valueRange.end)),
    valueRange,
    detached,
  };
}

/** Applies edits that do not overlap. */
export function applyEdits(text: string, edits: readonly TextEdit[]) {
  if (edits.length === 0) return text;
  const parts: string[] = [];
  let index = 0;
  for (const edit of edits.toSorted(
    (a, b) => a.start - b.start || a.end - b.end,
  )) {
    parts.push(text.slice(index, edit.start), edit.text);
    index = Math.max(index, edit.end);
  }
  parts.push(text.slice(index));
  return parts.join("");
}

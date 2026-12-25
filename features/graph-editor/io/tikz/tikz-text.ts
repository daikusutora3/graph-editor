import { findClosing, skipTrivia } from "./tikz-source";

const ESCAPES: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  $: "\\$",
  "&": "\\&",
  "#": "\\#",
  "%": "\\%",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

const TEXT_COMMANDS: Record<string, string> = {
  textbackslash: "\\",
  textasciitilde: "~",
  textasciicircum: "^",
  textunderscore: "_",
  textdollar: "$",
  textbraceleft: "{",
  textbraceright: "}",
  textbar: "|",
  textless: "<",
  textgreater: ">",
};

/** Commands that change the look of a text and not what it says. */
const FONT_COMMANDS =
  /^(?:tiny|scriptsize|footnotesize|small|normalsize|[lL]arge|LARGE|[hH]uge|(?:bf|md)series|(?:it|sl|sc|up)shape|(?:tt|sf|rm)family|normalfont|bf|it|tt|sf|rm|sc|sl|em|emph|text(?:bf|md|it|sl|sc|up|tt|sf|rm|normal)?|mbox|strut|centering|boldmath)$/;

function escapeText(text: string) {
  return text.replace(/[\\{}$&#%_~^]/g, (character) => ESCAPES[character]!);
}

/**
 * Writes a label the way the canvas shows it. A `$…$` pair stays math, as in
 * TeX; everything else is literal text.
 */
export function encodeTikzLabel(label: string) {
  // oxlint-disable-next-line no-control-regex
  const text = label.replace(/[\u0000-\u001f\u007f]+/g, " ");
  let result = "";
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("$", index);
    const close = open < 0 ? -1 : literalMathEnd(text, open);
    if (open < 0) break;
    if (close < 0) {
      result += escapeText(text.slice(index, open + 1));
      index = open + 1;
      continue;
    }
    result += escapeText(text.slice(index, open)) + text.slice(open, close + 1);
    index = close + 1;
  }
  return result + escapeText(text.slice(index));
}

function mathEnd(text: string, from: number) {
  for (let index = from; index < text.length; index += 1) {
    if (text[index] === "\\") index += 1;
    else if (text[index] === "$") return index;
  }
  return -1;
}

/** The `$` that closes the math opened at `open`, or -1 for a literal one. */
function literalMathEnd(text: string, open: number) {
  const close = mathEnd(text, open + 1);
  if (close <= open + 1) return -1;
  const body = text.slice(open + 1, close);
  return /^\s|\s$|%/.test(body) ||
    /\d/.test(text[close + 1] ?? "") ||
    !hasBalancedBraces(body)
    ? -1
    : close;
}

export function hasBalancedBraces(text: string) {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\\") index += 1;
    else if (text[index] === "{") depth += 1;
    else if (text[index] === "}" && --depth < 0) return false;
  }
  return depth === 0 && !/(^|[^\\])(\\\\)*\\$/.test(text);
}

/** Spaces that TeX would join or drop, so that a label compares as printed. */
export function normalizeLabel(label: string) {
  // oxlint-disable-next-line no-control-regex
  return label.replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim();
}

export type DecodedLabel = {
  text: string;
  /** A character that TeX does not accept outside math, such as `_`. */
  invalid?: string;
};

/** The label a node text stands for; commands it does not know stay as code. */
export function decodeTikzLabel(source: string): DecodedLabel {
  if (!/[\\{}$&#%_~^\s]/.test(source)) return { text: source };
  let text = "";
  let invalid: string | undefined;
  // A group right after a command is its argument, so it stays with the command.
  let afterCommand = false;
  let index = 0;
  while (index < source.length) {
    const character = source[index]!;
    const isArgument = afterCommand && character === "{";
    afterCommand = false;
    if (character === "%") {
      const newline = source.indexOf("\n", index);
      index = newline < 0 ? source.length : skipTrivia(source, newline + 1);
      continue;
    }
    if (/\s/.test(character)) {
      text += " ";
      index += 1;
      while (/\s/.test(source[index] ?? "")) index += 1;
      continue;
    }
    if (character === "$" || source.startsWith("\\(", index)) {
      const open = character === "$" ? 1 : 2;
      const close =
        open === 1
          ? mathEnd(source, index + 1)
          : source.indexOf("\\)", index + 2);
      if (close > 0) {
        text += `$${source
          .slice(index + open, close)
          .replace(/\s+/g, " ")
          .trim()}$`;
        index = close + open;
        continue;
      }
      invalid ??= "$";
    }
    if (character === "\\") {
      const word = /^\\([a-zA-Z]+)\s*(\{\})?/.exec(
        source.slice(index, index + 40),
      );
      if (word) {
        const color = /^\\(?:text)?color\s*\{[^{}]*\}/.exec(
          source.slice(index),
        );
        if (color || FONT_COMMANDS.test(word[1]!)) {
          index += (color ?? word)[0].length;
          continue;
        }
        const known = Object.hasOwn(TEXT_COMMANDS, word[1]!)
          ? TEXT_COMMANDS[word[1]!]
          : undefined;
        text += known ?? word[0];
        afterCommand = known === undefined;
        index += word[0].length;
        continue;
      }
      const next = source[index + 1] ?? "";
      text += "{}$&#%_".includes(next)
        ? next
        : " ,;:!\\".includes(next)
          ? " "
          : `\\${next}`;
      index += 2;
      continue;
    }
    if (character === "{" || character === "}") {
      const end = character === "{" ? findClosing(source, index + 1, "}") : -1;
      if (end > 0) {
        const decoded = decodeTikzLabel(source.slice(index + 1, end));
        text += isArgument ? source.slice(index, end + 1) : decoded.text;
        invalid ??= decoded.invalid;
        afterCommand = isArgument;
        index = end;
      }
      index += 1;
      continue;
    }
    if (character === "~") text += " ";
    else {
      if ("_^&#".includes(character)) invalid ??= character;
      text += character;
    }
    index += 1;
  }
  text = text.replace(/ {2,}/g, " ").trim();
  return invalid ? { text, invalid } : { text };
}

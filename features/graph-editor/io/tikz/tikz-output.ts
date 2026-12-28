import type { TikzPicture } from "./tikz-picture";
import { skipTrivia } from "./tikz-source";

export const TIKZ_PREAMBLE =
  "\\usepackage{tikz}\n\\usetikzlibrary{arrows.meta,shapes.misc}";
const header = [
  "% Add to your document preamble:",
  ...TIKZ_PREAMBLE.split("\n").map((line) => `% ${line}`),
].join("\n");

export function tikzHeader(japanese: boolean) {
  return japanese
    ? header + "\n% Japanese labels need LuaLaTeX with \\usepackage{luatexja}."
    : header;
}

function hasGeneratedHeader(text: string, start: number) {
  const prefix = text.slice(0, start).replaceAll("\r\n", "\n");
  return prefix === header + "\n" || prefix === tikzHeader(true) + "\n";
}

/** The file always keeps its source. Only the clipboard targets the figure. */
export function tikzOutput(picture: TikzPicture) {
  const { text, environment } = picture;
  if (!environment) return { figure: text, document: false, generated: false };
  const { start, end } = environment;
  const document =
    skipTrivia(text, 0, start) < start || skipTrivia(text, end) < text.length;
  return {
    figure: text.slice(start, end),
    document,
    generated: !document && hasGeneratedHeader(text, start),
  };
}

/** A fresh export comes straight from the writer, without parsing it again. */
export function generatedTikzOutput(text: string) {
  const start = text.indexOf("\\begin{tikzpicture}");
  return {
    figure: start < 0 ? text : text.slice(start).trimEnd(),
    document: false,
    generated: true,
  };
}

/** Only hide complete lines of the writer's setup, never an author's preamble. */
export function tikzSetupEnd(picture: TikzPicture) {
  const { text, definitionsEnd, environment } = picture;
  if (
    !environment ||
    !definitionsEnd ||
    !hasGeneratedHeader(text, environment.start) ||
    skipTrivia(text, environment.end) < text.length
  )
    return 0;
  const rest = text.slice(definitionsEnd);
  const gap = /^[ \t]*\r?\n(?:[ \t]*\r?\n)*/.exec(rest);
  if (!gap) return 0;
  const end = definitionsEnd + gap[0].length;
  if (end >= picture.body.end) return 0;
  // Only fold the short block of styles and colors emitted by the writer.
  const lines = text.slice(environment.start, end).split("\n");
  if (
    lines.length > 64 ||
    !lines[0]?.startsWith("\\begin{tikzpicture}[x=") ||
    !lines
      .slice(1)
      .every((line) =>
        /^(?:\s*$|  ge (?:vertex|edge|label)\/\.style=|  \\(?:definecolor\{ge-|tikzset\{ge ))/.test(
          line,
        ),
      )
  )
    return 0;
  return end;
}

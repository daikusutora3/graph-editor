import type { TikzNotice, TikzProblem, TikzStatement } from "../tikz-picture";
import { lineEnd, trimRange, type SourceRange } from "../tikz-source";
import type { Source } from "./types";

const FULLWIDTH = /[\u3000\uff01-\uff5e]/;

const MAX_PROBLEMS = 20;

export class ParseDiagnostics {
  private readonly problems: TikzProblem[] = [];
  private readonly notices: TikzNotice[] = [];
  constructor(private readonly statements: readonly TikzStatement[]) {}
  get hasProblems() {
    return this.problems.length > 0;
  }
  /**
   * Notices in the order of the text. What is left out as a whole needs no word
   * about its parts, and a loop does not repeat itself.
   */
  outerNotices() {
    const known = new Set<string>();
    let covered = -1;
    return this.notices
      .sort((a, b) => a.start - b.start || b.end - a.end)
      .filter(({ code, end, start }) => {
        const key = `${code} ${start} ${end}`;
        if (end <= covered || known.has(key)) return false;
        known.add(key);
        if (code === "not-drawn") covered = end;
        return true;
      });
  }

  /** After a mistake, a node that seems missing may just not have been read. */
  relevantProblems() {
    const first = this.problems.findIndex(
      ({ code }) => code !== "unknown-node",
    );
    return this.problems.filter(
      ({ code }, index) =>
        first < 0 || index < first || code !== "unknown-node",
    );
  }

  fail(code: TikzProblem["code"], start: number, end: number, detail = "") {
    if (this.problems.length < MAX_PROBLEMS)
      this.problems.push({ code, start, end, detail });
  }

  notice(code: TikzNotice["code"], start: number, end: number, detail = "") {
    this.notices.push({ code, start, end, detail });
  }

  /** Positions of loop text point at the loop itself. */
  private place(source: Source, range: SourceRange): SourceRange {
    if (source.loop === null) return range;
    const { start, end } = this.statements[source.loop]!;
    return { start, end };
  }

  failAt(
    source: Source,
    code: TikzProblem["code"],
    range: SourceRange,
    detail = "",
  ) {
    const { start, end } = this.place(source, range);
    this.fail(code, start, end, detail);
  }

  noticeAt(
    source: Source,
    code: TikzNotice["code"],
    range: SourceRange,
    detail = "",
  ) {
    const { start, end } = this.place(source, range);
    this.notice(code, start, end, detail);
  }

  /** Asks for a semicolon after the first line of what goes on for too long. */
  failAtEnd(source: Source, start: number, end: number) {
    const { text } = source;
    const line = trimRange(text, { start, end: lineEnd(text, start, end) });
    this.failAt(source, "missing-semicolon", {
      start: Math.max(start, line.end - 1),
      end: line.end,
    });
  }

  /** Reports the first full-width character, which TeX would print or refuse. */
  failFullwidth(source: Source, range: SourceRange) {
    const found = FULLWIDTH.exec(source.text.slice(range.start, range.end));
    if (!found) return false;
    const start = range.start + found.index;
    this.failAt(source, "fullwidth", { start, end: start + 1 }, found[0]);
    return true;
  }

  failUnexpected(source: Source, index: number, end: number) {
    const character = source.text[index] ?? "";
    if (this.failFullwidth(source, { start: index, end: index + 1 })) return;
    const line = source.text.slice(
      index,
      Math.min(end, lineEnd(source.text, index)),
    );
    const word = /^(?:\\?[a-zA-Z]+|[^\sa-zA-Z(){}[\];]+|.)/u.exec(line)?.[0];
    this.failAt(
      source,
      "unexpected",
      { start: index, end: index + (word?.length ?? 1) },
      word ?? character,
    );
  }

  /** Points at the name itself where it is written out in the range. */
  failUnknownNode(source: Source, range: SourceRange, name: string) {
    const index = source.text.slice(range.start, range.end).lastIndexOf(name);
    const start = range.start + index;
    this.failAt(
      source,
      "unknown-node",
      name && index >= 0 ? { start, end: start + name.length } : range,
      name,
    );
  }
}

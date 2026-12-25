import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_NODES,
  isGraphText,
} from "../../core/graph/graph-limits";
import { readColorDefinition, readTikzColor } from "./tikz-colors";
import {
  applyFrame,
  BASE_FRAME,
  readPosition,
  splitTopLevel,
  transformFrame,
  type TikzFrame,
  type TikzPoint,
} from "./tikz-coordinates";
import { mixedArrowEdges } from "./tikz-graph";
import {
  expandCommand,
  expandForeach,
  isConditional,
  MAX_LOOP_ITEMS,
  readConditional,
  readForeach,
  replaceMacros,
  type TikzCommand,
} from "./tikz-loops";
import {
  NODE_RADIUS_CM,
  readEdgeLook,
  readNodeLook,
  type NodeLook,
  type TikzColors,
  type TikzLookContext,
} from "./tikz-looks";
import {
  defineLegacyStyle,
  defineStyles,
  visitOptions,
  type TikzStyles,
} from "./tikz-options";
import type {
  OptionList,
  TikzEdge,
  TikzEdgeSource,
  TikzNode,
  TikzNotice,
  TikzPicture,
  TikzProblem,
  TikzStatement,
} from "./tikz-picture";
import {
  commandEnd,
  findClosing,
  lineEnd,
  lineStart,
  plainSource,
  readOptions,
  skipTrivia,
  trimRange,
  wordEnd,
  type SourceRange,
  type TikzOption,
} from "./tikz-source";
import { decodeTikzLabel } from "./tikz-text";
import { evaluateTikzNumber, evaluateTikzValue } from "./tikz-values";

const PATH_COMMANDS = new Set([
  "path",
  "draw",
  "fill",
  "filldraw",
  "shade",
  "shadedraw",
  "pattern",
  "clip",
  "useasboundingbox",
  "node",
  "coordinate",
]);
/** Commands that can only start a statement, so a path before them is over. */
const STATEMENT_COMMANDS = new Set([
  ...PATH_COMMANDS,
  "foreach",
  "begin",
  "end",
  "matrix",
  "graph",
  "tikzset",
  "definecolor",
  "colorlet",
]);
const DEFINITIONS =
  /\\(tikzset|tikzstyle|definecolor|colorlet|def|newcommand|renewcommand|providecommand|pgfmathsetmacro|pgfmathtruncatemacro)(?![a-zA-Z])/g;
const FULLWIDTH = /[\u3000\uff01-\uff5e]/;
/** Beamer's way of showing something on some slides only. */
const OVERLAYS = /^(?:only|onslide|uncover|visible|invisible)$/;
const OVERLAY_SPEC = /^\s*<[^<>;{}[\]]*>/;
/** Places that only TeX can work out. */
const TEX_PLACE = /^(?:current |intersection|[a-z ]+ cs:)|\\/;
const LABEL_POSITION =
  /^(?:midway|pos|near start|near end|very near start|very near end|at start|at end|sloped)$/;

/** Keys that belong to one node and not to all that look like it. */
const INDIVIDUAL_KEYS =
  /^(?:name|at|label|pin|xshift|yshift|shift|node distance|initial.*|accepting.*|".*|(?:above|below|left|right).*)$/;

const MAX_PROBLEMS = 20;
const MAX_EXPANDED_CHARS = 2_000_000;
const MAX_NESTING = 40;

type Source = {
  text: string;
  /** The loop that wrote this text, or null for the document itself. */
  loop: number | null;
};

type Scope = {
  frame: TikzFrame;
  /** What paths inherit: arrows, colors, bends. */
  options: TikzOption[];
  /** The `node distance`: one length, or a vertical `and` a horizontal one. */
  distance: string;
  onGrid: boolean;
};

type NamedPoint = { node: number };

/** A point of a path. A node written there later sets `node`. */
type PathPoint = TikzPoint & { node: number | null; range: SourceRange };

type NodeText = {
  range: SourceRange;
  head: number;
  lists: OptionList[];
  name: SourceRange | null;
  position: SourceRange | null;
  content: SourceRange | null;
};

type Connector = {
  kind: TikzEdgeSource["kind"];
  range: SourceRange;
  lists: OptionList[];
  controls: [TikzPoint, TikzPoint] | null;
  /** Whether the second control point counts from the end of the curve. */
  fromTarget: boolean;
  labels: NodeText[];
};

type EdgeDraft = Connector & { from: PathPoint; to: PathPoint };

function middle(points: readonly TikzPoint[]): TikzPoint {
  const count = Math.max(1, points.length);
  return {
    x: points.reduce((sum, { x }) => sum + x, 0) / count,
    y: points.reduce((sum, { y }) => sum + y, 0) / count,
  };
}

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

const ownOptions = (lists: readonly OptionList[]) =>
  lists.flatMap((list) => list.options);

export function parseTikz(text: string): TikzPicture {
  return new PictureReader(text).read();
}

class PictureReader {
  private readonly nodes: TikzNode[] = [];
  private readonly edges: TikzEdge[] = [];
  private readonly statements: TikzStatement[] = [];
  private readonly problems: TikzProblem[] = [];
  private readonly notices: TikzNotice[] = [];
  private readonly missing = new Set<string>();
  private readonly names = new Map<string, NamedPoint>();
  private styles: TikzStyles = new Map();
  private colors: TikzColors = new Map();
  private macros = new Map<string, string>();
  private readonly commands = new Map<string, TikzCommand>();
  private expandedChars = 0;
  /** Where definitions at the start of the body end. */
  private definitionsEnd: number | null = null;

  constructor(private readonly text: string) {}

  read(): TikzPicture {
    const { text } = this;
    const source: Source = { text, loop: null };
    const scope: Scope = {
      frame: BASE_FRAME,
      options: [],
      distance: "1cm and 1cm",
      onGrid: false,
    };
    const begin = findCommand(text, /\\begin\s*\{tikzpicture\}/g, 0);
    this.readPreamble(source, begin?.start ?? 0, scope);

    let index = begin?.end ?? 0;
    let options: SourceRange | null = null;
    if (begin) {
      const bracket = skipTrivia(text, index);
      if (text[bracket] === "[") {
        const close = findClosing(text, bracket + 1, "]");
        if (close < 0) this.fail("unclosed", bracket, bracket + 1, "[");
        else {
          options = { start: bracket + 1, end: close };
          this.applyScopeOptions(source, options, scope);
          index = close + 1;
        }
      }
    }
    const frame = scope.frame;
    const bodyStart = index;
    const bodyEnd = this.readBody(source, index, text.length, scope, 0);
    const closing = /^\\end\s*\{tikzpicture\}/.exec(
      text.slice(bodyEnd, bodyEnd + 40),
    );
    if (begin && !closing && this.problems.length === 0)
      this.fail("missing-end", begin.start, begin.end, "tikzpicture");
    if (!begin && bodyEnd < text.length)
      this.fail("unexpected", bodyEnd, lineEnd(text, bodyEnd), "\\end");
    const next =
      closing &&
      findCommand(
        text,
        /\\begin\s*\{tikzpicture\}/g,
        bodyEnd + closing[0].length,
      );
    if (next) this.notice("second-picture", next.start, next.end);

    return {
      text,
      ...this.collectElements(),
      statements: this.statements,
      body: { start: bodyStart, end: bodyEnd },
      definitionsEnd: this.definitionsEnd,
      options,
      begin: begin && {
        start: begin.start,
        end: options ? options.end + 1 : begin.end,
      },
      frame,
      styles: this.styles,
      colors: this.colors,
      names: this.names,
      missing: this.missing,
      problems: this.relevantProblems(),
      notices: this.outerNotices(),
    };
  }

  /**
   * Notices in the order of the text. What is left out as a whole needs no word
   * about its parts, and a loop does not repeat itself.
   */
  private outerNotices() {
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
  private relevantProblems() {
    const first = this.problems.findIndex(
      ({ code }) => code !== "unknown-node",
    );
    return this.problems.filter(
      ({ code }, index) =>
        first < 0 || index < first || code !== "unknown-node",
    );
  }

  /** Keeps coordinates that no edge uses out of the graph. */
  private collectElements() {
    const used = new Set(this.edges.flatMap((edge) => [edge.from, edge.to]));
    const indexes = new Map<number, number>();
    const nodes: TikzNode[] = [];
    this.nodes.forEach((node, index) => {
      if (node.isPoint && !used.has(index)) return;
      node.isShadowed =
        node.name !== "" && this.names.get(node.name)?.node !== index;
      indexes.set(index, nodes.length);
      nodes.push(node);
    });
    for (const edge of this.edges) {
      edge.from = indexes.get(edge.from)!;
      edge.to = indexes.get(edge.to)!;
    }
    for (const statement of this.statements)
      statement.nodes = statement.nodes.flatMap(
        (index) => indexes.get(index) ?? [],
      );
    const { edges } = this;
    if (nodes.length > GRAPH_MAX_NODES)
      this.fail("too-many-nodes", 0, 0, String(nodes.length));
    if (edges.length > GRAPH_MAX_EDGES)
      this.fail("too-many-edges", 0, 0, String(edges.length));
    for (const { source, statement } of mixedArrowEdges(edges)) {
      const whole = this.statements[statement]!;
      this.notice(
        "mixed-arrows",
        source?.from.start ?? whole.start,
        source?.to.end ?? whole.end,
      );
    }
    return { nodes, edges };
  }

  private fail(
    code: TikzProblem["code"],
    start: number,
    end: number,
    detail = "",
  ) {
    if (this.problems.length < MAX_PROBLEMS)
      this.problems.push({ code, start, end, detail });
  }

  private notice(
    code: TikzNotice["code"],
    start: number,
    end: number,
    detail = "",
  ) {
    this.notices.push({ code, start, end, detail });
  }

  /** Positions of loop text point at the loop itself. */
  private place(source: Source, range: SourceRange): SourceRange {
    if (source.loop === null) return range;
    const { start, end } = this.statements[source.loop]!;
    return { start, end };
  }

  private failAt(
    source: Source,
    code: TikzProblem["code"],
    range: SourceRange,
    detail = "",
  ) {
    const { start, end } = this.place(source, range);
    this.fail(code, start, end, detail);
  }

  private noticeAt(
    source: Source,
    code: TikzNotice["code"],
    range: SourceRange,
    detail = "",
  ) {
    const { start, end } = this.place(source, range);
    this.notice(code, start, end, detail);
  }

  /** Asks for a semicolon after the first line of what goes on for too long. */
  private failAtEnd(source: Source, start: number, end: number) {
    const { text } = source;
    const line = trimRange(text, { start, end: lineEnd(text, start, end) });
    this.failAt(source, "missing-semicolon", {
      start: Math.max(start, line.end - 1),
      end: line.end,
    });
  }

  /** Reports the first full-width character, which TeX would print or refuse. */
  private failFullwidth(source: Source, range: SourceRange) {
    const found = FULLWIDTH.exec(source.text.slice(range.start, range.end));
    if (!found) return false;
    const start = range.start + found.index;
    this.failAt(source, "fullwidth", { start, end: start + 1 }, found[0]);
    return true;
  }

  private failUnexpected(source: Source, index: number, end: number) {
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
  private failUnknownNode(source: Source, range: SourceRange, name: string) {
    const index = source.text.slice(range.start, range.end).lastIndexOf(name);
    const start = range.start + index;
    this.failAt(
      source,
      "unknown-node",
      name && index >= 0 ? { start, end: start + name.length } : range,
      name,
    );
  }

  private readPreamble(source: Source, end: number, scope: Scope) {
    DEFINITIONS.lastIndex = 0;
    for (
      let match = DEFINITIONS.exec(source.text);
      match && match.index < end;
      match = DEFINITIONS.exec(source.text)
    ) {
      if (isInComment(source.text, match.index)) continue;
      const next = this.readDefinition(
        source,
        match[1]!,
        match.index + match[0].length,
        end,
        scope,
      );
      if (next !== null) DEFINITIONS.lastIndex = next;
    }
  }

  /** Reads a definition command; null if it is not written as expected. */
  private readDefinition(
    source: Source,
    command: string,
    from: number,
    end: number,
    scope: Scope,
  ): number | null {
    const { text } = source;
    const group = (start: number): SourceRange | null => {
      const open = skipTrivia(text, start, end);
      if (text[open] !== "{") return null;
      const close = findClosing(text, open + 1, "}", end);
      return close < 0 ? null : { start: open + 1, end: close };
    };
    const contents = (range: SourceRange) =>
      plainSource(text.slice(range.start, range.end));
    const first = group(from);

    if (command === "tikzset") {
      if (!first) return null;
      this.applyScopeOptions(source, first, scope);
      return first.end + 1;
    }
    if (command === "tikzstyle") {
      if (!first) return null;
      const equals = skipTrivia(text, first.end + 1, end);
      const append = text.startsWith("+=", equals);
      const open = skipTrivia(text, equals + (append ? 2 : 1), end);
      const close =
        text[open] === "[" ? findClosing(text, open + 1, "]", end) : -1;
      if (close < 0) return null;
      const body = { start: open + 1, end: close };
      defineLegacyStyle(
        this.styles,
        contents(first),
        readOptions(text, body, source.loop !== null),
        source.loop === null ? body : null,
        append,
      );
      return close + 1;
    }
    if (command === "definecolor" || command === "colorlet") {
      const second = first && group(first.end + 1);
      if (!first || !second) return null;
      const name = contents(first);
      if (command === "colorlet") {
        const color = readTikzColor(contents(second), this.colors);
        if (color) this.colors.set(name, color);
        return second.end + 1;
      }
      const third = group(second.end + 1);
      if (!third) return null;
      const color = readColorDefinition(contents(second), contents(third));
      if (color) this.colors.set(name, color);
      return third.end + 1;
    }

    // \def\r{2}, \newcommand{\r}{2}, \pgfmathsetmacro\r{1+1}, \newcommand{\v}[2]{…}
    const bare = /^\s*\\([a-zA-Z]+)((?:#\d)*)/.exec(
      text.slice(from, from + 80),
    );
    const name =
      bare?.[1] ?? (first && /^\\([a-zA-Z]+)$/.exec(contents(first))?.[1]);
    let index = bare ? from + bare[0].length : first ? first.end + 1 : from;
    const counted = /^\s*\[(\d)\](?:\s*\[([^[\]]*)\])?/.exec(
      text.slice(index, index + 200),
    );
    if (counted) index += counted[0].length;
    const value = group(index);
    if (!name || !value) return null;
    const count = Number(counted?.[1] ?? (bare?.[2]?.length ?? 0) / 2);
    if (count > 0) {
      this.commands.set(name, {
        arguments: count,
        fallback: counted?.[2] ?? null,
        body: contents(value),
      });
      return value.end + 1;
    }
    let body = replaceMacros(contents(value), this.macros);
    if (command.startsWith("pgfmath")) {
      const result = evaluateTikzNumber(body);
      if (result !== null)
        body = String(
          command === "pgfmathtruncatemacro"
            ? Math.trunc(result)
            : Number(result.toFixed(5)),
        );
    }
    this.macros.set(name, body);
    return value.end + 1;
  }

  private applyScopeOptions(source: Source, range: SourceRange, scope: Scope) {
    const options = defineStyles(
      source.text,
      readOptions(source.text, range, source.loop !== null),
      this.styles,
    );
    visitOptions(options, this.styles, (option, root) => {
      const frame = transformFrame(
        scope.frame,
        this.withMacros(option),
        (name) => this.placeOf(name),
      );
      if (frame) scope.frame = frame;
      else if (option.key === "node distance" && option.value !== null)
        scope.distance = option.value;
      else if (option.key === "on grid")
        scope.onGrid = option.value !== "false";
      else scope.options.push(option === root ? option : { ...option });
    });
  }

  private withMacros(option: TikzOption): TikzOption {
    return option.value?.includes("\\")
      ? { ...option, value: replaceMacros(option.value, this.macros) }
      : option;
  }

  /** Reads statements up to a closing `\end` or brace and returns its index. */
  private readBody(
    source: Source,
    from: number,
    end: number,
    scope: Scope,
    depth: number,
  ): number {
    const { text } = source;
    let index = from;
    let unknown: SourceRange | null = null;
    while (true) {
      const before = unknown;
      unknown = null;
      index = skipTrivia(text, index, end);
      if (index >= end) return end;
      const character = text[index]!;
      if (character === ";") {
        index += 1;
        continue;
      }
      if (character === "}") {
        if (depth === 0) {
          this.failUnexpected(source, index, end);
          index += 1;
          continue;
        }
        return index;
      }
      if (character === "{") {
        const close = findClosing(text, index + 1, "}", end);
        if (close < 0) {
          this.failAt(
            source,
            "unclosed",
            { start: index, end: index + 1 },
            "{",
          );
          return end;
        }
        this.readNested(source, index + 1, close, scope, depth);
        index = close + 1;
        continue;
      }
      if (character !== "\\") {
        // A path that starts here means that its command is misspelled.
        if (before && character === "(")
          this.failUnexpected(source, before.start, before.end);
        else this.failUnexpected(source, index, end);
        index = this.nextStatement(source, index + 1, end);
        continue;
      }

      const wordStop = commandEnd(text, index);
      const command = text.slice(index + 1, wordStop);
      const overlay =
        PATH_COMMANDS.has(command) || OVERLAYS.test(command)
          ? OVERLAY_SPEC.exec(
              text.slice(wordStop, Math.min(end, wordStop + 60)),
            )
          : null;
      const nameEnd = wordStop + (overlay?.[0].length ?? 0);
      if (OVERLAYS.test(command)) {
        index = nameEnd;
        continue;
      }
      if (command === "end") return index;
      if (command === "begin") {
        index = this.readEnvironment(source, index, end, scope, depth);
        continue;
      }
      if (PATH_COMMANDS.has(command)) {
        index = this.readPath(source, index, nameEnd, command, end, scope);
        continue;
      }
      if (command === "foreach") {
        index = this.readLoop(source, index, nameEnd, end, scope, depth);
        continue;
      }
      DEFINITIONS.lastIndex = index;
      const definition = DEFINITIONS.exec(text);
      if (definition?.index === index) {
        const next = this.readDefinition(source, command, nameEnd, end, scope);
        index = next ?? this.nextStatement(source, nameEnd, end);
        if (depth === 0 && this.statements.length === 0)
          this.definitionsEnd = index;
        continue;
      }
      if (isConditional(command)) {
        const range = { start: index, end: nameEnd };
        const next = this.readBranch(source, range, command, end, scope, depth);
        if (next !== null) {
          index = next;
          continue;
        }
      }
      const macro = this.commands.get(command);
      const call = macro && expandCommand(macro, text, nameEnd, end);
      if (call) {
        const range = { start: index, end: call.end };
        this.expand(source, range, command, [call.body], scope, depth);
        index = call.end;
        continue;
      }
      unknown = { start: index, end: nameEnd };
      index = this.readOther(source, index, nameEnd, command, end);
    }
  }

  /** Reads a group whose definitions end with it. */
  private readNested(
    source: Source,
    start: number,
    end: number,
    scope: Scope,
    depth: number,
  ) {
    if (depth >= MAX_NESTING) return start;
    const outer = {
      styles: this.styles,
      colors: this.colors,
      macros: this.macros,
    };
    this.styles = new Map(outer.styles);
    this.colors = new Map(outer.colors);
    this.macros = new Map(outer.macros);
    const stop = this.readBody(
      source,
      start,
      end,
      { ...scope, options: [...scope.options] },
      depth + 1,
    );
    this.styles = outer.styles;
    this.colors = outer.colors;
    this.macros = outer.macros;
    return stop;
  }

  private readEnvironment(
    source: Source,
    start: number,
    end: number,
    scope: Scope,
    depth: number,
  ): number {
    const { text } = source;
    const name = /^\\begin\s*\{([^{}]*)\}/.exec(text.slice(start, start + 80));
    if (!name) {
      this.failUnexpected(source, start, end);
      return this.nextStatement(source, start + 6, end);
    }
    const environment = name[1]!;
    const inner: Scope = { ...scope, options: [...scope.options] };
    let index = start + name[0].length;
    if (!/^(?:scope|pgfonlayer|tikzpicture)$/.test(environment)) {
      const close = findCommand(
        text,
        new RegExp(
          `\\\\end\\s*\\{${environment.replace(/[^a-zA-Z]/g, "\\$&")}\\}`,
          "g",
        ),
        index,
      );
      this.addOther(source, start, close?.end ?? end, "begin");
      return close?.end ?? end;
    }
    const bracket = skipTrivia(text, index, end);
    if (environment === "pgfonlayer" && text[bracket] === "{")
      index = findClosing(text, bracket + 1, "}", end) + 1 || end;
    else if (text[bracket] === "[") {
      const close = findClosing(text, bracket + 1, "]", end);
      if (close < 0) {
        this.failAt(
          source,
          "unclosed",
          { start: bracket, end: bracket + 1 },
          "[",
        );
        return end;
      }
      this.applyScopeOptions(source, { start: bracket + 1, end: close }, inner);
      index = close + 1;
    }
    const stop = this.readNested(source, index, end, inner, depth);
    const closing = /^\\end\s*\{([^{}]*)\}/.exec(text.slice(stop, stop + 80));
    if (closing?.[1] !== environment) {
      this.failAt(
        source,
        "missing-end",
        { start, end: start + name[0].length },
        environment,
      );
      return closing ? stop + closing[0].length : end;
    }
    return stop + closing[0].length;
  }

  /** Any other command: kept, and reported when it draws something. */
  private readOther(
    source: Source,
    start: number,
    nameEnd: number,
    command: string,
    end: number,
  ): number {
    const { text } = source;
    if (/^(?:matrix|graph|pic|datavisualization|calendar)$/.test(command)) {
      const semicolon = findClosing(text, nameEnd, ";", end);
      const stop = semicolon < 0 ? end : semicolon + 1;
      if (semicolon < 0) this.failAtEnd(source, start, end);
      this.addOther(source, start, stop, command);
      return stop;
    }
    let index = nameEnd;
    let hasArgument = false;
    while (true) {
      const next = skipTrivia(text, index, end);
      const close =
        text[next] === "{"
          ? findClosing(text, next + 1, "}", end)
          : text[next] === "["
            ? findClosing(text, next + 1, "]", end)
            : -1;
      if (close < 0) break;
      hasArgument = true;
      index = close + 1;
    }
    if (hasArgument) this.addOther(source, start, index, command);
    return index;
  }

  private addOther(
    source: Source,
    start: number,
    end: number,
    command: string,
  ) {
    this.noticeAt(source, "not-drawn", { start, end });
    if (source.loop === null)
      this.addStatement({ start, end, command, head: start, plain: false });
  }

  private addStatement(
    statement: SourceRange &
      Pick<TikzStatement, "command" | "head" | "plain"> &
      Partial<TikzStatement>,
  ) {
    this.statements.push({
      lists: [],
      nodes: [],
      edges: [],
      frame: BASE_FRAME,
      expansion: null,
      ...statement,
    });
    return this.statements.length - 1;
  }

  private readLoop(
    source: Source,
    start: number,
    nameEnd: number,
    end: number,
    scope: Scope,
    depth: number,
  ): number {
    const { text } = source;
    const loop = readForeach(text, nameEnd, end, this.macros);
    if (!loop || depth >= MAX_NESTING) {
      this.failAt(source, "unexpected", { start, end: nameEnd }, "\\foreach");
      return this.nextStatement(source, nameEnd, end);
    }
    if (loop.items.length > MAX_LOOP_ITEMS) {
      this.failAt(source, "too-large", { start, end: nameEnd }, "\\foreach");
      return loop.end;
    }
    const bodies = expandForeach(loop, text, this.macros);
    this.expand(
      source,
      { start, end: loop.end },
      "foreach",
      bodies,
      scope,
      depth,
    );
    return loop.end;
  }

  /** Reads what a loop or a macro writes out. */
  private expand(
    source: Source,
    range: SourceRange,
    command: string,
    bodies: readonly string[],
    scope: Scope,
    depth: number,
  ) {
    const expansion = bodies.join("\n");
    this.expandedChars += expansion.length;
    if (this.expandedChars > MAX_EXPANDED_CHARS || depth >= MAX_NESTING) {
      this.failAt(source, "too-large", range, `\\${command}`);
      return;
    }
    const loop =
      source.loop ??
      this.addStatement({
        ...range,
        command,
        head: range.start + command.length + 1,
        plain: true,
        frame: scope.frame,
        expansion,
      });
    for (const text of bodies)
      this.readNested({ text, loop }, 0, text.length, scope, depth);
  }

  /** Reads the part of `\ifnum … \fi` that TeX would; null without a `\fi`. */
  private readBranch(
    source: Source,
    { end: nameEnd, start }: SourceRange,
    command: string,
    end: number,
    scope: Scope,
    depth: number,
  ): number | null {
    const { text } = source;
    const found = readConditional(text, command, nameEnd, end, this.macros);
    if (!found) return null;
    const branch = found.isMet ? found.met : found.otherwise;
    if (found.isMet === null) this.addOther(source, start, found.end, command);
    else if (branch)
      this.readBody(source, branch.start, branch.end, scope, depth);
    return found.end;
  }

  private readList(source: Source, start: number, end: number): OptionList {
    const range = { start, end };
    return {
      range,
      options: readOptions(source.text, range, source.loop !== null).map(
        (option) => this.withMacros(option),
      ),
    };
  }

  /** Where reading can go on after a mistake. */
  private nextStatement(source: Source, from: number, end: number) {
    const semicolon = findClosing(source.text, from, ";", end);
    const line = lineEnd(source.text, from, end);
    return semicolon < 0 ? line : Math.min(semicolon + 1, Math.max(line, from));
  }

  private readPath(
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
      this.addStatement({
        start,
        end: nameEnd,
        command,
        head: nameEnd,
        plain: true,
        frame: scope.frame,
      });
    const statement = this.statements[id]!;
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
      this.addEdges(source, id, command, ownOptions(lists), drafts, scope);
      if (undrawn) {
        this.noticeAt(source, "not-drawn", { start, end: stop });
        if (!detached) statement.plain = false;
      }
      return stop;
    };
    const readInlineNode = (from: number, coordinate: boolean) => {
      const node = this.readNodeText(source, from, end, coordinate);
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
        const added = this.addNode(source, id, node, point, scope, coordinate);
        if (added === null) undrawn = true;
        else if (!node.position) point.node = added;
      }
      return node.range.end;
    };

    if (command === "node" || command === "coordinate") {
      const next = readInlineNode(nameEnd, command === "coordinate");
      if (next === null) return this.nextStatement(source, nameEnd, end);
      index = previousEnd = next;
    }

    while (true) {
      index = skipTrivia(text, index, end);
      if (index >= end) {
        this.failAt(source, "missing-semicolon", {
          start: Math.max(start, previousEnd - 1),
          end: previousEnd,
        });
        return finish(end);
      }
      const character = text[index]!;
      if (character === ";") {
        if (pending) {
          this.failAt(source, "missing-target", {
            start: index,
            end: index + 1,
          });
          return this.nextStatement(source, index, end);
        }
        return finish(index + 1);
      }
      if (character === "[") {
        const close = findClosing(text, index + 1, "]", end);
        if (close < 0) {
          this.failAt(
            source,
            "unclosed",
            { start: index, end: index + 1 },
            "[",
          );
          return end;
        }
        lists.push(this.readList(source, index + 1, close));
        index = previousEnd = close + 1;
        continue;
      }
      if (character === "(" || character === "+") {
        const next = this.readPoint(source, index, end, scope, point, base);
        if (!next) return this.nextStatement(source, index, end);
        if (pending) {
          drafts.push(connectPoints(pending, point, next.point));
          pending = null;
        }
        point = next.point;
        if (!next.isAside) base = point;
        index = previousEnd = next.end;
        continue;
      }
      const connector = this.readConnector(source, index, end, scope, base);
      if (connector === "failed") return this.nextStatement(source, index, end);
      if (connector) {
        if (connector.kind !== "edge") {
          pending = connector;
          index = previousEnd = connectorEnd(connector);
          continue;
        }
        const next = this.readEdgeTarget(
          source,
          connector,
          end,
          scope,
          point,
          base,
        );
        if (!next) return this.nextStatement(source, index, end);
        drafts.push(connectPoints(connector, point, next.point));
        index = previousEnd = next.end;
        continue;
      }
      if (character === "\\") {
        const next = commandEnd(text, index);
        const name = text.slice(index + 1, next);
        if (STATEMENT_COMMANDS.has(name)) {
          this.failAt(source, "missing-semicolon", {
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
        if (next === null) return this.nextStatement(source, index, end);
        index = previousEnd = next;
        continue;
      }
      if (word === "cycle") {
        const run = this.lastRun(drafts);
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
          this.failAtEnd(source, index, end);
          return finish(end);
        }
        pending = null;
        index = previousEnd = semicolon;
        continue;
      }
      this.failUnexpected(source, index, end);
      return this.nextStatement(source, index, end);
    }
  }

  /** Reads `--`, `to[…]`, `edge[…]`, `.. controls …` or `|-`. */
  private readConnector(
    source: Source,
    index: number,
    end: number,
    scope: Scope,
    base: TikzPoint,
  ): Connector | null | "failed" {
    const { text } = source;
    const connector = (kind: Connector["kind"], stop: number): Connector => ({
      kind,
      range: { start: index, end: stop },
      lists: [],
      controls: null,
      fromTarget: false,
      labels: [],
    });
    if (text.startsWith("--", index)) return connector("line", index + 2);
    if (text.startsWith("|-", index) || text.startsWith("-|", index))
      return connector("corner", index + 2);
    if (text.startsWith("..", index)) {
      const word = skipTrivia(text, index + 2, end);
      if (!text.startsWith("controls", word)) return null;
      const start: PathPoint = {
        ...base,
        node: null,
        range: { start: word, end: word },
      };
      const first = this.readPoint(
        source,
        skipTrivia(text, word + 8, end),
        end,
        scope,
        start,
        base,
      );
      if (!first) return "failed";
      let next = skipTrivia(text, first.end, end);
      let second = first;
      let fromTarget = false;
      if (text.startsWith("and", next)) {
        const from = skipTrivia(text, next + 3, end);
        // Behind a `+`, the second point counts from the end of the curve.
        fromTarget = text[from] === "+";
        const point = this.readPoint(source, from, end, scope, start, {
          x: 0,
          y: 0,
        });
        if (!point) return "failed";
        second = point;
        next = skipTrivia(text, point.end, end);
      }
      if (!text.startsWith("..", next)) {
        this.failUnexpected(source, next, end);
        return "failed";
      }
      return {
        ...connector("curve", next + 2),
        controls: [first.point, second.point],
        fromTarget,
      };
    }
    const stop = wordEnd(text, index);
    const word = text.slice(index, stop);
    if (word !== "to" && word !== "edge") return null;
    const result = connector(word, stop);
    const bracket = skipTrivia(text, stop, end);
    if (text[bracket] !== "[") return result;
    const close = findClosing(text, bracket + 1, "]", end);
    if (close < 0) {
      this.failAt(
        source,
        "unclosed",
        { start: bracket, end: bracket + 1 },
        "[",
      );
      return "failed";
    }
    result.lists.push(this.readList(source, bracket + 1, close));
    return result;
  }

  /** Reads the labels and the target after `edge[…]`. */
  private readEdgeTarget(
    source: Source,
    connector: Connector,
    end: number,
    scope: Scope,
    from: PathPoint,
    base: TikzPoint,
  ) {
    const { text } = source;
    let index = connectorEnd(connector);
    while (true) {
      index = skipTrivia(text, index, end);
      const stop = wordEnd(text, index);
      const word = text.slice(index, stop);
      if (word === "node" || word === "coordinate") {
        const node = this.readNodeText(source, stop, end, word !== "node");
        if (!node) return null;
        if (word === "node") connector.labels.push(node);
        index = node.range.end;
        continue;
      }
      if (text[index] === "(" || text[index] === "+")
        return this.readPoint(source, index, end, scope, from, base);
      if (index >= end || text[index] === ";")
        this.failAt(source, "missing-target", {
          start: Math.min(index, end - 1),
          end: Math.min(index + 1, end),
        });
      else this.failUnexpected(source, index, end);
      return null;
    }
  }

  /** Reads `[…] (name) at (…) {text}`, in any order, after `node`. */
  private readNodeText(
    source: Source,
    from: number,
    end: number,
    coordinate: boolean,
  ): NodeText | null {
    const { text } = source;
    const node: NodeText = {
      range: { start: from, end: from },
      head: from,
      lists: [],
      name: null,
      position: null,
      content: null,
    };
    const word = text.lastIndexOf("node", from);
    node.range.start = coordinate
      ? from - "coordinate".length
      : from - (from - word === 4 ? 4 : 0);
    let index = from;
    while (true) {
      const next = skipTrivia(text, index, end);
      const character = text[next];
      if (character === "[") {
        const close = findClosing(text, next + 1, "]", end);
        if (close < 0) {
          this.failAt(source, "unclosed", { start: next, end: next + 1 }, "[");
          return null;
        }
        node.lists.push(this.readList(source, next + 1, close));
        index = close + 1;
      } else if (character === "(") {
        const close = findClosing(text, next + 1, ")", end);
        if (close < 0) {
          this.failAt(source, "unclosed", { start: next, end: next + 1 }, "(");
          return null;
        }
        node.name = trimRange(text, { start: next + 1, end: close });
        index = close + 1;
      } else if (/^at(?![a-zA-Z])/.test(text.slice(next, next + 3))) {
        const open = skipTrivia(text, next + 2, end);
        const close = text[open] === "(" ? pointEnd(text, open, end) : -1;
        if (close < 0) {
          if (!this.failFullwidth(source, { start: open, end: open + 1 }))
            this.failAt(source, "bad-position", { start: next, end: next + 2 });
          return null;
        }
        node.position = { start: open, end: close };
        index = close;
      } else if (character === "{" && !coordinate) {
        const close = findClosing(text, next + 1, "}", end);
        if (close < 0) {
          this.failAt(source, "unclosed", { start: next, end: next + 1 }, "{");
          return null;
        }
        node.content = { start: next + 1, end: close };
        node.range.end = close + 1;
        return node;
      } else if (coordinate) {
        node.range.end = index;
        return node;
      } else {
        if (!this.failFullwidth(source, { start: next, end: next + 1 }))
          this.failAt(source, "missing-text", {
            start: node.range.start,
            end: index,
          });
        return null;
      }
    }
  }

  /** Reads `(…)`, `+(…)` or `++(…)`; `()` stands for `from`. */
  private readPoint(
    source: Source,
    index: number,
    end: number,
    scope: Scope,
    from: PathPoint,
    base: TikzPoint,
  ): { point: PathPoint; end: number; isAside?: boolean } | null {
    const { text } = source;
    const plus = /^\+{0,2}/.exec(text.slice(index, index + 2))![0].length;
    const open = skipTrivia(text, index + plus, end);
    if (text[open] !== "(") {
      if (open >= end || text[open] === ";")
        this.failAt(source, "missing-target", {
          start: Math.min(open, end - 1),
          end: Math.min(open + 1, end),
        });
      else this.failUnexpected(source, open, end);
      return null;
    }
    const stop = pointEnd(text, open, end);
    if (stop < 0) {
      this.failAt(source, "unclosed", { start: open, end: open + 1 }, "(");
      return null;
    }
    const range = { start: index, end: stop };
    const content = plainSource(text.slice(open + 1, stop - 1));
    // `edge … ()` ends where it started.
    if (content === "") return { point: { ...from, range }, end: stop };
    const found = this.resolvePoint(source, content, range, scope);
    if (!found) return null;
    if (plus === 0) return { point: { ...found, range }, end: stop };
    const zero = applyFrame(scope.frame, { x: 0, y: 0 });
    return {
      point: {
        x: base.x + found.x - zero.x,
        y: base.y + found.y - zero.y,
        node: null,
        range,
      },
      end: stop,
      isAside: plus === 1,
    };
  }

  /** The place that the text between two parentheses stands for. */
  private resolvePoint(
    source: Source,
    written: string,
    range: SourceRange,
    scope: Scope,
  ): (TikzPoint & { node: number | null }) | null {
    const content = replaceMacros(written, this.macros).trim();
    if (content.startsWith("$"))
      return this.resolveSum(
        source,
        content.replace(/^\$|\$$/g, ""),
        range,
        scope,
      );
    if (content.startsWith("[")) {
      const close = findClosing(content, 1, "]");
      if (close > 0) {
        const inner: Scope = { ...scope, options: [] };
        this.applyScopeOptions(
          { text: content, loop: source.loop ?? null },
          { start: 1, end: close },
          inner,
        );
        const rest = content.slice(close + 1).trim();
        const found = this.resolvePoint(source, rest, range, {
          ...inner,
          frame: scope.frame,
        });
        if (!found) return null;
        const before = applyFrame(scope.frame, { x: 0, y: 0 });
        const after = applyFrame(inner.frame, { x: 0, y: 0 });
        return {
          x: found.x + after.x - before.x,
          y: found.y + after.y - before.y,
          node: null,
        };
      }
    }
    const corner = /^(.*?)\s*(\|-|-\|)\s*(.*)$/.exec(content);
    if (corner) {
      const read = (part: string) =>
        this.resolvePoint(
          source,
          part.replace(/^\{(.*)\}$/, "$1"),
          range,
          scope,
        );
      const first = read(corner[1]!);
      const second = first && read(corner[3]!);
      if (!first || !second) return null;
      return corner[2] === "|-"
        ? { x: first.x, y: second.y, node: null }
        : { x: second.x, y: first.y, node: null };
    }
    if (/[,:]/.test(content)) {
      const position = readPosition(content, scope.frame);
      if (position) return { ...applyFrame(scope.frame, position), node: null };
      if (TEX_PLACE.test(content)) return this.guessPlace(source, range);
      if (splitTopLevel(content, ",").length > 1 || content.includes(":")) {
        this.failAt(source, "bad-position", range, `(${written})`);
        return null;
      }
    }
    const node = this.findNamed(content);
    if (node === null && TEX_PLACE.test(content))
      return this.guessPlace(source, range);
    if (node === null) {
      if (source.loop !== null || !this.failFullwidth(source, range))
        this.failUnknownNode(source, range, content.split(".")[0]!);
      return null;
    }
    const { x, y } = this.nodes[node]!;
    return { x, y, node };
  }

  /** Stands in for a place that only TeX knows: the middle of the nodes. */
  private guessPlace(source: Source, range: SourceRange) {
    this.noticeAt(source, "not-drawn", range);
    return { ...middle(this.nodes), node: null };
  }

  private placeOf(name: string): TikzPoint | null {
    const node = this.findNamed(name);
    return node === null ? null : this.nodes[node]!;
  }

  private findNamed(name: string) {
    const dot = name.indexOf(".");
    const found =
      this.names.get(name) ??
      (dot > 0 ? this.names.get(name.slice(0, dot).trim()) : undefined);
    return found ? found.node : null;
  }

  /** Reads `(a)+(1,0)`, `2*(a)` and `(a)!0.5!(b)` from the calc library. */
  private resolveSum(
    source: Source,
    content: string,
    range: SourceRange,
    scope: Scope,
  ): (TikzPoint & { node: null }) | null {
    const bad = () => {
      this.failAt(source, "bad-position", range, `($${content}$)`);
      return null;
    };
    const total = { x: 0, y: 0, node: null };
    let index = skipTrivia(content, 0);
    let isFirst = true;
    const readTerm = () => {
      if (content[index] !== "(") return bad();
      const close = pointEnd(content, index, content.length);
      if (close < 0) return bad();
      const point = this.resolvePoint(
        source,
        content.slice(index + 1, close - 1),
        range,
        scope,
      );
      index = skipTrivia(content, close);
      return point;
    };
    while (index < content.length) {
      const sign = content[index] === "-" ? -1 : 1;
      if (content[index] === "+" || content[index] === "-")
        index = skipTrivia(content, index + 1);
      else if (!isFirst) return bad();
      let factor = sign;
      if (content[index] !== "(") {
        const star = content.indexOf("*", index);
        const value =
          star < 0 ? null : evaluateTikzNumber(content.slice(index, star));
        if (value === null) return bad();
        factor *= value;
        index = skipTrivia(content, star + 1);
      }
      const start = readTerm();
      if (!start) return null;
      let place: TikzPoint = start;
      while (content[index] === "!") {
        const mark = content.indexOf("!", index + 1);
        const share =
          mark < 0
            ? null
            : evaluateTikzNumber(content.slice(index + 1, mark).trim());
        if (share === null) return bad();
        index = skipTrivia(content, mark + 1);
        const goal = readTerm();
        if (!goal) return null;
        place = {
          x: place.x + (goal.x - place.x) * share,
          y: place.y + (goal.y - place.y) * share,
        };
      }
      // Vectors such as (1,0) carry the frame's shift only once.
      const zero = applyFrame(scope.frame, { x: 0, y: 0 });
      const isVector = !isFirst && start.node === null;
      total.x += factor * (place.x - (isVector ? zero.x : 0));
      total.y += factor * (place.y - (isVector ? zero.y : 0));
      isFirst = false;
    }
    return isFirst ? bad() : total;
  }

  private lookContext(scope: Scope): TikzLookContext {
    return {
      styles: this.styles,
      colors: this.colors,
      inherited: scope.options,
      missing: this.missing,
    };
  }

  /** Adds a node, or returns null for text that is not a vertex. */
  private addNode(
    source: Source,
    statement: number,
    node: NodeText,
    from: PathPoint,
    scope: Scope,
    coordinate: boolean,
  ): number | null {
    const { text } = source;
    const look = readNodeLook(
      ownOptions(node.lists),
      this.lookContext(scope),
      coordinate,
    );
    const written = node.name
      ? plainSource(text.slice(node.name.start, node.name.end))
      : look.name;
    const name = replaceMacros(written, this.macros);
    if (!coordinate && !name && !look.visible) return null;
    if (look.fit !== null) {
      if (name) this.addFrame(name, look.fit, statement);
      return null;
    }

    let center: TikzPoint | null = { x: from.x, y: from.y };
    const position = node.position
      ? plainSource(text.slice(node.position.start + 1, node.position.end - 1))
      : look.at;
    if (position !== null) {
      center = this.resolvePoint(
        source,
        position,
        node.position ?? node.range,
        scope,
      );
    } else if (look.placement) {
      center = this.placeBeside(source, look.placement, node.range, scope);
    }
    if (!center) center = { x: from.x, y: from.y };
    // A node keeps its size and its direction inside a scaled or turned scope.
    let own: TikzFrame = { ...scope.frame, matrix: BASE_FRAME.matrix };
    for (const option of look.transforms)
      own = transformFrame(own, option) ?? own;
    const offset = applyFrame(own, { x: 0, y: 0 });

    const label = node.content
      ? this.readLabel(source, node.content)
      : { text: "" };
    const outside = label.text === "" ? look.outsideLabel : null;
    const shown = outside ? decodeTikzLabel(outside.text) : label;
    this.checkLabel(
      source,
      shown,
      outside?.range ?? node.content ?? node.range,
    );

    const index = this.nodes.length;
    this.nodes.push({
      isShadowed: false,
      isPoint: coordinate,
      template: coordinate
        ? null
        : ownOptions(node.lists)
            .filter(
              (option) =>
                !look.colorOptions.includes(option) &&
                option !== look.placement?.option &&
                !INDIVIDUAL_KEYS.test(option.key),
            )
            .map(({ start, end }) => text.slice(start, end)),
      name,
      label: shown.text,
      x: center.x + offset.x,
      y: center.y + offset.y,
      color: look.color,
      statement,
      source:
        source.loop === null
          ? {
              frame: scope.frame,
              offset,
              name: node.name,
              position: node.position,
              placement:
                position === null ? (look.placement?.option ?? null) : null,
              lists: node.lists,
              colorOptions: look.colorOptions,
              label: outside?.range ?? node.content,
              head: node.head,
            }
          : null,
    });
    this.statements[statement]!.nodes.push(index);
    if (name) this.names.set(name, { node: index });
    return index;
  }

  /** A frame around nodes is nothing to show, but edges can lead to it. */
  private addFrame(name: string, fit: string, statement: number) {
    const inside = [...fit.matchAll(/\(([^()]*)\)/g)].flatMap(
      ([, inner]) => this.placeOf(inner!.trim()) ?? [],
    );
    this.names.set(name, { node: this.nodes.length });
    this.nodes.push({
      isShadowed: false,
      ...middle(inside),
      isPoint: true,
      template: null,
      name,
      label: "",
      color: undefined,
      statement,
      source: null,
    });
  }

  /** Resolves `right=of a`, `above left=1cm of b` and `right of=a`. */
  private placeBeside(
    source: Source,
    { distance, option }: NonNullable<NodeLook["placement"]>,
    range: SourceRange,
    scope: Scope,
  ): TikzPoint | null {
    const older = option.key.endsWith(" of");
    const side = older ? option.key.slice(0, -3) : option.key;
    const [, spacing = "", target = ""] = older
      ? [null, "", option.value ?? ""]
      : (/^(.*?)\s*\bof\s+(.*)$/.exec(option.value ?? "") ?? []);
    const name = target.trim();
    const anchor = this.findNamed(name);
    if (anchor === null) {
      this.failUnknownNode(source, range, name);
      return null;
    }
    const [vertical = "", horizontal] = replaceMacros(
      spacing.trim() || (distance ?? scope.distance),
      this.macros,
    ).split(/\band\b/);
    const isSingle = older || horizontal === undefined;
    const length = (part: string, { x, y }: TikzPoint, isAcross: boolean) => {
      const { hasUnit, value } = evaluateTikzValue(part.trim()) ?? {
        hasUnit: true,
        value: 1,
      };
      if (!hasUnit) return { x: value * x, y: value * y };
      return isAcross ? { x: value, y: 0 } : { x: 0, y: value };
    };
    const { xVector, yVector } = scope.frame;
    const across = length(isSingle ? vertical : horizontal, xVector, true);
    const up = length(vertical, yVector, false);

    const dx = /left/.test(side) ? -1 : /right/.test(side) ? 1 : 0;
    const dy = /below/.test(side) ? -1 : /above/.test(side) ? 1 : 0;
    const slope = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
    const reach = isSingle ? slope : 1;
    const { isPoint, x, y } = this.nodes[anchor]!;
    // `right=of a` measures from border to border, `right of=a` between centres.
    // A bare point has no border, and `on grid` makes no difference to it.
    const borders = older ? 0 : isPoint ? 1 : scope.onGrid ? 0 : 2;
    const gap = borders * NODE_RADIUS_CM * slope;
    return {
      x: x + dx * ((across.x + up.x) * reach + gap),
      y: y + dy * ((across.y + up.y) * reach + gap),
    };
  }

  /** Loops write their variables into labels; elsewhere macros stay. */
  private readLabel({ loop, text }: Source, { end, start }: SourceRange) {
    const label = text.slice(start, end);
    return decodeTikzLabel(
      loop === null ? label : replaceMacros(label, this.macros),
    );
  }

  private checkLabel(
    source: Source,
    label: { text: string; invalid?: string },
    range: SourceRange,
  ) {
    if (!isGraphText(label.text)) this.failAt(source, "label-too-long", range);
    if (label.invalid)
      this.noticeAt(source, "label-code", range, label.invalid);
  }

  /** The last lines of a path that nothing but bare points separates. */
  private lastRun(drafts: readonly EdgeDraft[]) {
    const lines = drafts.filter(({ kind }) => kind !== "edge");
    let start = lines.length - 1;
    while (start > 0) {
      const { from } = lines[start]!;
      const isBare = from.node === null || this.nodes[from.node]!.isPoint;
      if (!isBare || lines[start - 1]!.to !== from) break;
      start -= 1;
    }
    return lines.slice(Math.max(0, start));
  }

  private addEdges(
    source: Source,
    statement: number,
    command: string,
    pathOptions: readonly TikzOption[],
    drafts: readonly EdgeDraft[],
    scope: Scope,
  ) {
    const { text } = source;
    const context = this.lookContext(scope);
    const run = this.lastRun(drafts);
    for (const draft of drafts) {
      const range = { start: draft.from.range.start, end: draft.to.range.end };
      const look = readEdgeLook(
        {
          kind: draft.kind,
          drawn: /^(?:draw|filldraw|shadedraw)$/.test(command),
          path: pathOptions,
          own: ownOptions(draft.lists),
          from: draft.from,
          to: draft.to,
          isLoop: draft.from.node !== null && draft.from.node === draft.to.node,
          controls: draft.controls,
          frame: scope.frame,
        },
        context,
      );
      if (!look.drawn && draft.labels.length === 0) continue;
      const { node: from } = draft.from;
      const { node: to } = draft.to;
      if (from === null || to === null || !look.drawn || !look.shape) {
        this.noticeAt(source, "not-drawn", range);
        if (source.loop === null) this.statements[statement]!.plain = false;
        continue;
      }
      if (!look.exact) this.noticeAt(source, "curve", range);

      for (const { lists } of draft.labels)
        for (const { key } of ownOptions(lists))
          if (key.startsWith("ge ") && !this.styles.has(key))
            this.missing.add(key);
      const labels = draft.labels.map((node) => ({
        node,
        decoded: this.readLabel(source, node.content!),
      }));
      const written = labels.find(({ decoded }) => decoded.text !== "");
      const quoted = written ? null : look.quotedLabel;
      const label =
        written?.decoded ??
        (quoted ? decodeTikzLabel(quoted.text) : { text: "" });
      const main = written ?? labels[0];
      for (const extra of labels)
        if (extra !== main && extra.decoded.text !== "")
          this.noticeAt(source, "extra-label", extra.node.range);
      this.checkLabel(
        source,
        label,
        written?.node.content ?? quoted?.range ?? range,
      );

      const index = this.edges.length;
      this.edges.push({
        from,
        to,
        label: label.text,
        color: look.color,
        arrows: look.arrows,
        // TeX puts the tips of a path at the ends of its last unbroken line.
        hidesTips:
          draft.kind !== "edge" &&
          (look.arrows.start || look.arrows.end) &&
          !(look.arrows.start && draft === run[0]) &&
          !(look.arrows.end && draft === run.at(-1)),
        arrowOption: look.arrowOption,
        bend: look.shape.bend,
        loop: look.shape.loop,
        template: look.shape.loop
          ? null
          : [
              command === "node" ? "path" : command,
              draft.kind === "edge" ? "edge" : "line",
              ...pathOptions
                .filter((option) => !look.colorOptions.includes(option))
                .map(({ start, end }) => text.slice(start, end)),
            ],
        statement,
        source:
          source.loop === null
            ? {
                kind: draft.kind,
                from: draft.from.range,
                to: draft.to.range,
                connector: draft.range,
                lists: draft.lists,
                labels: draft.labels.map((node) => node.range),
                label: main
                  ? { node: main.node.range, content: main.node.content! }
                  : quoted
                    ? { node: quoted.option, content: quoted.range }
                    : null,
                colorOptions: look.colorOptions,
                bendOptions: look.bendOptions,
              }
            : null,
      });
      this.statements[statement]!.edges.push(index);
      for (const node of draft.labels)
        this.nameLabel(source, statement, node, draft);
    }
  }

  /** A named label can be the end of another path. */
  private nameLabel(
    source: Source,
    statement: number,
    node: NodeText,
    draft: EdgeDraft,
  ) {
    if (!node.name) return;
    const name = plainSource(source.text.slice(node.name.start, node.name.end));
    this.names.set(name, { node: this.nodes.length });
    this.statements[statement]!.nodes.push(this.nodes.length);
    this.nodes.push({
      isShadowed: false,
      isPoint: true,
      template: null,
      name,
      label: "",
      x: (draft.from.x + draft.to.x) / 2,
      y: (draft.from.y + draft.to.y) / 2,
      color: undefined,
      statement,
      source: null,
    });
  }
}

const connectorEnd = ({ range, lists }: Connector) =>
  lists[0] ? lists[0].range.end + 1 : range.end;

/** The index after the parenthesis that closes the one at `open`, or -1. */
function pointEnd(text: string, open: number, end: number) {
  const inner = skipTrivia(text, open + 1, end);
  if (text[inner] === "$") {
    const close = text.indexOf("$)", inner + 1);
    return close < 0 || close >= end ? -1 : close + 2;
  }
  const from =
    text[inner] === "[" ? findClosing(text, inner + 1, "]", end) + 1 : open + 1;
  const close = from <= 0 ? -1 : findClosing(text, from, ")", end);
  return close < 0 ? -1 : close + 1;
}

function isInComment(text: string, index: number) {
  return /(^|[^\\])(\\\\)*%/.test(text.slice(lineStart(text, index), index));
}

function findCommand(
  text: string,
  pattern: RegExp,
  from: number,
): SourceRange | null {
  pattern.lastIndex = from;
  for (let match = pattern.exec(text); match; match = pattern.exec(text))
    if (!isInComment(text, match.index))
      return { start: match.index, end: match.index + match[0].length };
  return null;
}

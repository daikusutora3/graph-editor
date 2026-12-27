import {
  BASE_FRAME,
  transformFrame,
  type TikzPoint,
} from "../tikz-coordinates";
import { replaceMacros, type TikzCommand } from "../tikz-loops";
import type { TikzColors, TikzLookContext } from "../tikz-looks";
import { defineStyles, visitOptions, type TikzStyles } from "../tikz-options";
import type {
  OptionList,
  TikzEdge,
  TikzNode,
  TikzStatement,
} from "../tikz-picture";
import {
  findClosing,
  readOptions,
  type SourceRange,
  type TikzOption,
} from "../tikz-source";
import { ParseDiagnostics } from "./diagnostics";
import type { Source, Scope, NamedPoint } from "./types";

export class ParseContext {
  readonly nodes: TikzNode[] = [];
  readonly edges: TikzEdge[] = [];
  readonly statements: TikzStatement[] = [];

  readonly missing = new Set<string>();
  readonly names = new Map<string, NamedPoint>();
  styles: TikzStyles = new Map();
  colors: TikzColors = new Map();
  macros = new Map<string, string>();
  readonly commands = new Map<string, TikzCommand>();
  expandedChars = 0;
  /** Where definitions at the start of the body end. */
  definitionsEnd: number | null = null;

  readonly diagnostics = new ParseDiagnostics(this.statements);
  applyScopeOptions(source: Source, range: SourceRange, scope: Scope) {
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

  addStatement(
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

  /** Report missing delimiters at the opening token, or its enclosing loop. */
  requiredClosing(
    source: Source,
    open: number,
    delimiter: "]" | "}" | ")",
    end: number,
  ) {
    const close = findClosing(source.text, open + 1, delimiter, end);
    if (close < 0)
      this.diagnostics.failAt(
        source,
        "unclosed",
        { start: open, end: open + 1 },
        source.text[open],
      );
    return close;
  }

  readList(source: Source, start: number, end: number): OptionList {
    const range = { start, end };
    return {
      range,
      options: readOptions(source.text, range, source.loop !== null).map(
        (option) => this.withMacros(option),
      ),
    };
  }

  placeOf(name: string): TikzPoint | null {
    const node = this.findNamed(name);
    return node === null ? null : this.nodes[node]!;
  }

  findNamed(name: string) {
    const dot = name.indexOf(".");
    const found =
      this.names.get(name) ??
      (dot > 0 ? this.names.get(name.slice(0, dot).trim()) : undefined);
    return found ? found.node : null;
  }

  lookContext(scope: Scope): TikzLookContext {
    return {
      styles: this.styles,
      colors: this.colors,
      inherited: scope.options,
      missing: this.missing,
    };
  }
}

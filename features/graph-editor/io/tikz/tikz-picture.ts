import type { GraphColor } from "../../core/graph/model";
import type { TikzColorTable } from "./tikz-colors";
import type { TikzFrame, TikzPoint } from "./tikz-coordinates";
import type { CanvasLoop } from "./tikz-curves";
import type { ArrowTips, TikzStyles } from "./tikz-options";
import type { SourceRange, TikzOption } from "./tikz-source";

/** Something that keeps the picture from being read; nothing is applied. */
export type TikzProblem = SourceRange & {
  code:
    | "missing-semicolon"
    | "missing-text"
    | "missing-target"
    | "missing-end"
    | "unclosed"
    | "unexpected"
    | "fullwidth"
    | "unknown-node"
    | "bad-position"
    | "label-too-long"
    | "too-many-nodes"
    | "too-many-edges"
    | "too-large";
  detail: string;
};

/** Something that stays in the text although the canvas cannot show it. */
export type TikzNotice = SourceRange & {
  code:
    | "not-drawn"
    | "extra-label"
    | "mixed-arrows"
    | "curve"
    | "label-code"
    | "second-picture";
  detail: string;
};

/** An option list without its brackets. */
export type OptionList = { range: SourceRange; options: TikzOption[] };

/** Where the parts of a node are written, for changing them in place. */
export type TikzNodeSource = {
  frame: TikzFrame;
  /** What the node's own `xshift` and similar keys add, in centimetres. */
  offset: TikzPoint;
  /** Without the parentheses. */
  name: SourceRange | null;
  /** The parentheses after `at`, and the same with the `at`. */
  position: SourceRange | null;
  /** The key that places the node instead, such as `right=of a`. */
  placement: TikzOption | null;
  lists: OptionList[];
  colorOptions: TikzOption[];
  /** Between the braces, or in a `label=…` key. */
  label: SourceRange | null;
  /** Right after `\node`, where an option list can go. */
  head: number;
};

export type TikzNode = {
  name: string;
  /** The name went on to another node further down in the text. */
  isShadowed: boolean;
  label: string;
  /** Centimetres on paper, y upwards. */
  x: number;
  y: number;
  color: GraphColor | undefined;
  /** A bare point, such as a `\coordinate`, that an edge makes a node. */
  isPoint: boolean;
  /** The options that a new node written like this one would get. */
  template: string[] | null;
  statement: number;
  /** Null when a loop wrote the node, which has no place of its own. */
  source: TikzNodeSource | null;
};

export type TikzEdgeSource = {
  kind: "line" | "to" | "edge" | "curve" | "corner";
  /** With the parentheses. */
  from: SourceRange;
  to: SourceRange;
  /** `--`, `to`, `edge`, `|-` or the whole `.. controls … ..`. */
  connector: SourceRange;
  /** The option list after `to` or `edge`. */
  lists: OptionList[];
  label: { node: SourceRange; content: SourceRange } | null;
  /** Every text along the edge, of which the canvas shows one. */
  labels: SourceRange[];
  colorOptions: TikzOption[];
  bendOptions: TikzOption[];
};

export type TikzEdge = {
  /** Indexes into the picture's nodes, in the order they are written. */
  from: number;
  to: number;
  label: string;
  color: GraphColor | undefined;
  arrows: ArrowTips;
  /** Inside a longer path, where TeX leaves out the arrow tips. */
  hidesTips: boolean;
  /** The key behind the arrows, which can sit in a style, and what led there. */
  arrowOption: { leaf: TikzOption; root: TikzOption } | null;
  /** Distance of the control point to the right of the chord, in centimetres. */
  bend: { distance: number; weight: number } | null;
  loop: CanvasLoop | null;
  /** The command, `edge` or `line`, and the path options of a similar edge. */
  template: string[] | null;
  statement: number;
  source: TikzEdgeSource | null;
};

export type TikzStatement = SourceRange & {
  /** `node`, `draw`, … or `foreach`. */
  command: string;
  /** The option lists of the path itself. */
  lists: OptionList[];
  /** Right after the command, where an option list can go. */
  head: number;
  nodes: number[];
  edges: number[];
  /** Holds nothing but its nodes and edges. */
  plain: boolean;
  frame: TikzFrame;
  /** What a loop writes out, or null for any other statement. */
  expansion: string | null;
};

export type TikzPicture = {
  text: string;
  nodes: TikzNode[];
  edges: TikzEdge[];
  statements: TikzStatement[];
  /** Between `\begin{tikzpicture}[…]` and `\end{tikzpicture}`. */
  body: SourceRange;
  /** The end of the definitions at the start of the body, if there are any. */
  definitionsEnd: number | null;
  /** Option list of the picture, without the brackets; null without one. */
  options: SourceRange | null;
  /** Null for statements without a surrounding environment. */
  begin: SourceRange | null;
  /** The complete first tikzpicture, including both environment commands. */
  environment: SourceRange | null;
  frame: TikzFrame;
  styles: TikzStyles;
  colors: TikzColorTable;
  /** Everything a name has been given to, on the canvas or not. */
  names: ReadonlyMap<string, unknown>;
  /** `ge …` styles and colors that are used but not defined. */
  missing: ReadonlySet<string>;
  problems: TikzProblem[];
  notices: TikzNotice[];
};

import type { TikzFrame, TikzPoint } from "../tikz-coordinates";
import type { OptionList, TikzEdgeSource } from "../tikz-picture";
import type { SourceRange, TikzOption } from "../tikz-source";

export type Source = {
  text: string;
  /** The loop that wrote this text, or null for the document itself. */
  loop: number | null;
};

export type Scope = {
  frame: TikzFrame;
  /** What paths inherit: arrows, colors, bends. */
  options: TikzOption[];
  /** The `node distance`: one length, or a vertical `and` a horizontal one. */
  distance: string;
  onGrid: boolean;
};

export type NamedPoint = { node: number };

/** A point of a path. A node written there later sets `node`. */
export type PathPoint = TikzPoint & { node: number | null; range: SourceRange };

export type NodeText = {
  range: SourceRange;
  head: number;
  lists: OptionList[];
  name: SourceRange | null;
  position: SourceRange | null;
  content: SourceRange | null;
};

export type Connector = {
  kind: TikzEdgeSource["kind"];
  range: SourceRange;
  lists: OptionList[];
  controls: [TikzPoint, TikzPoint] | null;
  /** Whether the second control point counts from the end of the curve. */
  fromTarget: boolean;
  labels: NodeText[];
};

export type EdgeDraft = Connector & { from: PathPoint; to: PathPoint };

import type { EdgeId, NodeId } from "../graph/model";

export type EditorLayout = "desktop" | "compact" | "mobile";

export type EditorMode = "select" | "node" | "edge";
export type RangeSelectionFilter = "all" | "nodes" | "edges";

export type EditorPanel =
  | "app"
  | "layouts"
  | "settings"
  | "menu"
  | "export"
  | "png"
  | "starter"
  | "shortcuts";

/** Where the graph is edited: as a drawing, or as TikZ text beside it. */
/** On phones the drawing can be edited without ending the TikZ session. */
export type EditorView = "visual" | "tikz" | "tikz-graph";

export type SelectionTarget =
  { kind: "node"; nodeId: NodeId } | { kind: "edge"; edgeId: EdgeId };

export type SelectionState = {
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
};

export type EdgeDraft = NodeId | null;

export type RenderedPoint = {
  x: number;
  y: number;
};

export type GraphCanvasExportOptions = {
  scope: "full" | "viewport" | "natural" | "natural-fixed";
  background: "white" | "black" | "transparent";
  maxWidth?: number;
  maxHeight?: number;
  includeSelection: boolean;

  signal?: AbortSignal;
};

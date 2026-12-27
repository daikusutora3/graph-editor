import {
  estimateLabelWidth,
  NODE_SIZE_PX,
  NODE_FONT_PX,
  NODE_LABEL_PADDING_PX,
} from "../../core/graph/node-size";
import type { GraphModel } from "../../core/graph/model";
import { readCanvasPalette } from "../cytoscape/graph-canvas-viewport";

type NodeTypography = {
  nodeSize: number;
  nodeFontSize: number;
  fontFamily: string;
};

let context: CanvasRenderingContext2D | null = null;
// Cache one measurement per label without serializing the font and label on
// each lookup. Copy only the metrics, since a palette can change in place.
const widths = new Map<string, NodeTypography & { width: number }>();
export function measureNodeWidth(
  label: string,
  { nodeSize, nodeFontSize, fontFamily }: NodeTypography,
) {
  if (!label) return nodeSize;
  const cached = widths.get(label);
  if (
    cached &&
    cached.nodeSize === nodeSize &&
    cached.nodeFontSize === nodeFontSize &&
    cached.fontFamily === fontFamily
  )
    return cached.width;
  if (typeof document !== "undefined")
    context ??= document.createElement("canvas").getContext("2d");
  if (context) context.font = `600 ${nodeFontSize}px ${fontFamily}`;
  const width = Math.max(
    nodeSize,
    Math.ceil(
      (context?.measureText(label).width ??
        estimateLabelWidth(label, nodeFontSize)) +
        NODE_LABEL_PADDING_PX * 2,
    ),
  );
  if (widths.size >= 4096 && !cached) widths.clear();
  widths.set(label, { nodeSize, nodeFontSize, fontFamily, width });
  return width;
}
export function clearNodeMeasurements() {
  widths.clear();
}

export function withMeasuredNodeGeometry(
  model: GraphModel,
  palette = typeof document === "undefined"
    ? {
        nodeSize: NODE_SIZE_PX,
        nodeFontSize: NODE_FONT_PX,
        fontFamily: "sans-serif",
      }
    : readCanvasPalette(),
): GraphModel {
  return {
    ...model,
    nodes: model.nodes.map((node) => ({
      ...node,
      measuredHeight: palette.nodeSize,
      measuredWidth: measureNodeWidth(
        model.settings.showNodeLabels ? node.label : "",
        palette,
      ),
    })),
  };
}

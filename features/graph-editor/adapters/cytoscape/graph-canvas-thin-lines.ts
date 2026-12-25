import type { Core } from "cytoscape";

type Draw = (context: CanvasRenderingContext2D, ...rest: unknown[]) => void;
type CanvasRenderer = { drawNode?: Draw; drawEdge?: Draw };

/**
 * Draws edges and the outlines of vertices at least a pixel wide, however far
 * the graph is zoomed out. Thinner lines fade away, and browsers leave gaps in
 * them, so that edges look dashed.
 */
export function keepThinLinesWhole(cy: Core) {
  const renderer = (
    cy as unknown as { renderer: () => CanvasRenderer }
  ).renderer();
  const { drawNode, drawEdge } = renderer;
  const prepared = new WeakSet<CanvasRenderingContext2D>();
  const withWholeLines =
    (draw: Draw): Draw =>
    (context, ...rest) => {
      if (!prepared.has(context)) {
        prepared.add(context);
        widenThinStrokes(context);
      }
      draw.call(renderer, context, ...rest);
    };

  if (drawNode) renderer.drawNode = withWholeLines(drawNode);
  if (drawEdge) renderer.drawEdge = withWholeLines(drawEdge);
}

function widenThinStrokes(context: CanvasRenderingContext2D) {
  const stroke = context.stroke.bind(context) as (...path: Path2D[]) => void;
  context.stroke = (...path: Path2D[]) => {
    const pixel = 1 / context.getTransform().a;
    if (context.lineWidth < pixel) context.lineWidth = pixel;
    stroke(...path);
  };
}

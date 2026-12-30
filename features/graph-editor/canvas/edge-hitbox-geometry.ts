import { pillExtentTowards } from "../core/graph/node-size";
import type { EdgeLabelHitbox } from "../adapters/cytoscape/graph-canvas-hitboxes";
import {
  clampBow,
  curveFromControlPoint,
  edgeChord,
  edgeCurveSvgPath,
  quadraticControlThroughPoint,
} from "../core/layout/edge-route-geometry";
import { MIN_LOOP_STEP_PX } from "../core/layout/loop-size";
import { loopCurve, loopSvgPath, svgPoint } from "../core/view/edge-path";
import type { RenderedPoint } from "../core/view/types";

export type EdgeBend = {
  bowPx: number;
  bowT: number;
};

type BendEndpoints = Pick<
  EdgeLabelHitbox,
  "sourceX" | "sourceY" | "targetX" | "targetY"
> &
  Partial<Pick<EdgeLabelHitbox, "sourceWidth" | "targetWidth" | "nodeHeight">>;

function boundaryTowards(
  from: RenderedPoint,
  to: RenderedPoint,
  widthPx: number,
  heightPx: number,
): RenderedPoint {
  const { dx, dy, length } = edgeChord(from, to);
  const reach = pillExtentTowards(widthPx / 2, heightPx / 2, dx, dy);

  return {
    x: from.x + (dx / length) * reach,
    y: from.y + (dy / length) * reach,
  };
}

export function edgeBendFromRenderedPointer(
  edge: BendEndpoints,
  pointer: RenderedPoint,
  zoom: number,
): EdgeBend {
  const source = { x: edge.sourceX, y: edge.sourceY };
  const target = { x: edge.targetX, y: edge.targetY };

  const chord = edgeChord(source, target);
  if ((chord.dx === 0 && chord.dy === 0) || zoom <= 0) {
    return { bowPx: 0, bowT: 0.5 };
  }

  let control = quadraticControlThroughPoint(chord, pointer);
  const height = edge.nodeHeight ?? 0;

  if (height > 0) {
    const border = 2 * zoom;

    for (let step = 0; step < 4; step += 1) {
      const visibleChord = edgeChord(
        boundaryTowards(
          source,
          control,
          (edge.sourceWidth ?? height) + border,
          height + border,
        ),
        boundaryTowards(
          target,
          control,
          (edge.targetWidth ?? height) + border,
          height + border,
        ),
      );
      control = quadraticControlThroughPoint(visibleChord, pointer);
    }
  }

  const curve = curveFromControlPoint(chord, control, {
    limitBow: false,
  });

  return {
    bowPx:
      Math.round(clampBow(curve.controlPointDistancesPx[0] / zoom) * 10) / 10,
    bowT: Math.round(curve.controlPointWeights[0] * 1000) / 1000,
  };
}

export function createEdgeHitboxPath(edge: EdgeLabelHitbox) {
  if (edge.isLoop) {
    return createLoopHitboxPath(edge);
  }

  if (edge.sourceX === edge.targetX && edge.sourceY === edge.targetY) return "";

  return edgeCurveSvgPath(
    { x: edge.sourceX, y: edge.sourceY },
    { x: edge.targetX, y: edge.targetY },
    {
      controlPointDistancesPx: edge.controlPointDistancesPx ?? [edge.bowPx],
      controlPointWeights: edge.controlPointWeights ?? [0.5],
    },
  );
}

function createLoopHitboxPath(edge: EdgeLabelHitbox) {
  if (edge.loopPoints?.length === 5) {
    const [start, controlA, midpoint, controlB, end] = edge.loopPoints;
    return `M${svgPoint(start!)} Q${svgPoint(controlA!)} ${svgPoint(midpoint!)} Q${svgPoint(controlB!)} ${svgPoint(end!)}`;
  }
  return loopSvgPath(
    loopCurve(
      { x: edge.sourceX, y: edge.sourceY },
      edge.nodeHeight / 2,
      1.4 * (edge.loopStepSizePx ?? MIN_LOOP_STEP_PX),
      edge.loopDirectionDeg,
      edge.loopSweepDeg,
    ),
  );
}

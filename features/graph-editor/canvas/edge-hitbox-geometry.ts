import { pillExtentTowards } from "../core/graph/node-size";
import type { EdgeLabelHitbox } from "../adapters/cytoscape/graph-canvas-hitboxes";
import {
  clampBow,
  curveFromControlPoint,
  edgeCurveSvgPath,
  quadraticControlThroughPoint,
} from "../core/layout/edge-route-geometry";
import type { RenderedPoint } from "./graph-canvas-types";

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
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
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

  if (Math.hypot(target.x - source.x, target.y - source.y) === 0 || zoom <= 0) {
    return { bowPx: 0, bowT: 0.5 };
  }

  let control = quadraticControlThroughPoint(source, target, pointer);
  const height = edge.nodeHeight ?? 0;

  if (height > 0) {
    const border = 2 * zoom;

    for (let step = 0; step < 4; step += 1) {
      control = quadraticControlThroughPoint(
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
        pointer,
      );
    }
  }

  const curve = curveFromControlPoint(source, target, control, {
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
    return [
      `M${round(start!.x)} ${round(start!.y)}`,
      `Q${round(controlA!.x)} ${round(controlA!.y)}`,
      `${round(midpoint!.x)} ${round(midpoint!.y)}`,
      `Q${round(controlB!.x)} ${round(controlB!.y)}`,
      `${round(end!.x)} ${round(end!.y)}`,
    ].join(" ");
  }
  const direction = ((edge.loopDirectionDeg - 90) * Math.PI) / 180;
  const sweep = (edge.loopSweepDeg * Math.PI) / 180;
  const nodeRadius = edge.nodeHeight / 2;
  const loopRadius = 1.4 * (edge.loopStepSizePx ?? 40);
  const startAngle = direction - sweep / 2;
  const endAngle = direction + sweep / 2;
  const start = {
    x: edge.sourceX + Math.cos(startAngle) * nodeRadius,
    y: edge.sourceY + Math.sin(startAngle) * nodeRadius,
  };
  const end = {
    x: edge.sourceX + Math.cos(endAngle) * nodeRadius,
    y: edge.sourceY + Math.sin(endAngle) * nodeRadius,
  };
  const controlA = {
    x: edge.sourceX + Math.cos(startAngle) * loopRadius,
    y: edge.sourceY + Math.sin(startAngle) * loopRadius,
  };
  const controlB = {
    x: edge.sourceX + Math.cos(endAngle) * loopRadius,
    y: edge.sourceY + Math.sin(endAngle) * loopRadius,
  };

  return [
    `M${round(start.x)} ${round(start.y)}`,
    `C${round(controlA.x)} ${round(controlA.y)}`,
    `${round(controlB.x)} ${round(controlB.y)}`,
    `${round(end.x)} ${round(end.y)}`,
  ].join(" ");
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

import type { EdgeRoutingOverride } from "./model";
import { clamp } from "./graph-utils";

export const MAX_BOW_PX = 180;
const MIN_BOW_T = 0.05;
const MAX_BOW_T = 0.95;
const MAX_ROUTING_LOOP_DIRECTION_DEG = 360;
const MIN_ROUTING_LOOP_SWEEP_DEG = 20;
const MAX_ROUTING_LOOP_SWEEP_DEG = 180;

export function hasLoopOverride(routing: EdgeRoutingOverride | undefined) {
  return (
    routing?.loopDirectionDeg !== undefined ||
    routing?.loopSweepDeg !== undefined
  );
}

export function normalizeEdgeRoutingOverride(
  value: unknown,
): EdgeRoutingOverride | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const routing: EdgeRoutingOverride = {};
  const bowPx = finiteNumber(value.bowPx);
  const bowT = finiteNumber(value.bowT);
  const loopDirectionDeg = finiteNumber(value.loopDirectionDeg);
  const loopSweepDeg = finiteNumber(value.loopSweepDeg);

  if (bowPx != null) {
    routing.bowPx = clamp(bowPx, -MAX_BOW_PX, MAX_BOW_PX);

    if (bowT != null) {
      routing.bowT = clamp(bowT, MIN_BOW_T, MAX_BOW_T);
    }
  }

  if (loopDirectionDeg != null) {
    routing.loopDirectionDeg = clamp(
      loopDirectionDeg,
      -MAX_ROUTING_LOOP_DIRECTION_DEG,
      MAX_ROUTING_LOOP_DIRECTION_DEG,
    );
  }

  if (loopSweepDeg != null) {
    routing.loopSweepDeg = clamp(
      loopSweepDeg,
      MIN_ROUTING_LOOP_SWEEP_DEG,
      MAX_ROUTING_LOOP_SWEEP_DEG,
    );
  }

  return Object.keys(routing).length > 0 ? routing : undefined;
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

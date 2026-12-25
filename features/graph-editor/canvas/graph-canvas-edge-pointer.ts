"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { NodeHitbox } from "../adapters/cytoscape/graph-canvas-hitboxes";
import type { NodeId } from "../core/graph/model";
import type { RenderedPoint } from "./graph-canvas-types";

type CanvasPointer = { clientX: number; clientY: number };

/** Follows the pointer while edges are drawn: where it is, or on which vertex. */
export function useEdgePointer({
  active,
  hitboxPointFromPointer,
  nodeHitboxes,
}: {
  active: boolean;
  hitboxPointFromPointer: (pointer: CanvasPointer) => RenderedPoint;
  nodeHitboxes: NodeHitbox[];
}) {
  const [cursor, setCursor] = useState<RenderedPoint | null>(null);
  const [hoverNodeId, setHoverNodeId] = useState<NodeId | null>(null);
  const pointerRef = useRef<CanvasPointer | null>(null);

  const follow = useCallback(
    (pointer: CanvasPointer | null) => {
      pointerRef.current = pointer && {
        clientX: pointer.clientX,
        clientY: pointer.clientY,
      };
      setCursor(pointer && hitboxPointFromPointer(pointer));
    },
    [hitboxPointFromPointer],
  );

  useEffect(() => {
    if (active) return;
    follow(null);
    setHoverNodeId(null);
  }, [active, follow]);

  /** Finds the pointer again after the hitbox layer has moved under it. */
  const layerMoved = useCallback(() => {
    const pointer = pointerRef.current;
    if (pointer) setCursor(hitboxPointFromPointer(pointer));
  }, [hitboxPointFromPointer]);
  // The layer goes back in place when its hitboxes are read again.
  useLayoutEffect(layerMoved, [layerMoved, nodeHitboxes]);

  const leaveNode = useCallback(
    (nodeId: NodeId, pointer: CanvasPointer) => {
      follow(pointer);
      setHoverNodeId((current) => (current === nodeId ? null : current));
    },
    [follow],
  );
  const moveOnCanvas = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (
        !active ||
        (event.target instanceof Element &&
          event.target.closest("[data-edge-node-hitbox='true']"))
      )
        return;
      follow(event);
    },
    [active, follow],
  );
  const leaveCanvas = useCallback(() => {
    if (active) follow(null);
  }, [active, follow]);

  return {
    cursor,
    enterNode: setHoverNodeId,
    hoverNodeId,
    layerMoved,
    leaveCanvas,
    leaveNode,
    moveOnCanvas,
  };
}

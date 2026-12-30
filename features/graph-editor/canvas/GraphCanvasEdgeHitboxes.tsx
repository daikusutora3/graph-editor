"use client";

import {
  type PointerEvent as ReactPointerEvent,
  memo,
  useLayoutEffect,
  useEffectEvent,
  useRef,
} from "react";
import type { EdgeId } from "../core/graph/model";
import { useI18n } from "../i18n/I18nProvider";
import {
  edgeLabelHitArea,
  type EdgeLabelHitbox,
} from "../adapters/cytoscape/graph-canvas-hitboxes";
import type { RenderedPoint } from "../core/view/types";
import type { CanvasPointer } from "./graph-canvas-types";
import { isExtraFinger } from "./graph-canvas-zoom-gestures";
import {
  type EdgeBend,
  edgeBendFromRenderedPointer,
  createEdgeHitboxPath,
} from "./edge-hitbox-geometry";

type SelectEdgeHitboxesProps = {
  selectedEdgeIds: ReadonlySet<EdgeId>;
  edges: EdgeLabelHitbox[];
  rangeSelectionActive: boolean;
  weighted: boolean;
  onContextMenu: (edge: EdgeLabelHitbox, event: CanvasPointer) => void;

  getZoom: () => number;
  onBendPreview: (edgeId: EdgeId, bend: EdgeBend) => RenderedPoint | null;
  onBendCommit: (edgeId: EdgeId, bend: EdgeBend) => void;
  onBendCancel: (edgeId: EdgeId) => void;
  onEdit: (edgeId: EdgeId, position: RenderedPoint) => void;
  onRangeSelectionPointerDown: (event: ReactPointerEvent<Element>) => boolean;
  onSelect: (edgeId: EdgeId, additive: boolean) => void;
};

export function SelectEdgeHitboxes(props: SelectEdgeHitboxesProps) {
  const cancelPreview = useEffectEvent((id: EdgeId) => props.onBendCancel(id));
  const bendRef = useRef<{
    captureElement: Element;
    edgeId: EdgeId;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    bend: EdgeBend | null;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useLayoutEffect(() => {
    const cancelBend = (event?: PointerEvent) => {
      const bend = bendRef.current;
      if (!bend || bend.pointerId === event?.pointerId) return;
      bendRef.current = null;
      try {
        bend.captureElement.releasePointerCapture(bend.pointerId);
      } catch {}
      if (bend.moved) cancelPreview(bend.edgeId);
    };
    // A second finger turns the drag into a pinch.
    window.addEventListener("pointerdown", cancelBend, true);
    return () => {
      window.removeEventListener("pointerdown", cancelBend, true);
      suppressClickRef.current = false;
      cancelBend();
    };
  }, []);

  // Both the SVG path and its keyboard button point into the same rendered
  // list. Handle their events here so a large graph needs only one set of handlers.
  function hit(target: EventTarget) {
    if (!(target instanceof Element)) return;
    const index = target.getAttribute("data-hit-index");
    if (index === null) return;
    const edge = props.edges[Number(index)];
    if (edge) return { edge, element: target };
  }

  return (
    <div
      className="pointer-events-none absolute inset-0"
      inert={props.rangeSelectionActive}
      onPointerDownCapture={props.onRangeSelectionPointerDown}
      onPointerDown={(event) => {
        if (
          event.button !== 0 ||
          event.shiftKey ||
          event.metaKey ||
          event.ctrlKey ||
          isExtraFinger(event) ||
          props.rangeSelectionActive
        )
          return;
        const target = hit(event.target);
        if (!target) return;
        bendRef.current = {
          captureElement: target.element,
          edgeId: target.edge.id,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          bend: null,
        };
        try {
          target.element.setPointerCapture(event.pointerId);
        } catch {}
      }}
      onPointerMove={(event) => {
        const bend = bendRef.current;
        if (!bend || bend.pointerId !== event.pointerId) return;
        if (
          !bend.moved &&
          Math.hypot(event.clientX - bend.startX, event.clientY - bend.startY) <
            4
        )
          return;

        const edge = hit(bend.captureElement)?.edge;
        if (edge?.id !== bend.edgeId) return;
        if (!bend.moved) {
          bend.moved = true;
          props.onSelect(edge.id, false);
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        bend.bend = edgeBendFromRenderedPointer(
          edge,
          { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
          props.getZoom(),
        );
        props.onBendPreview(edge.id, bend.bend);
      }}
      onPointerUp={(event) => {
        const bend = bendRef.current;
        if (!bend || bend.pointerId !== event.pointerId) return;
        bendRef.current = null;
        try {
          bend.captureElement.releasePointerCapture(event.pointerId);
        } catch {}
        if (bend.moved && bend.bend !== null) {
          suppressClickRef.current = true;
          props.onBendCommit(bend.edgeId, bend.bend);
        }
      }}
      onPointerCancel={(event) => {
        const bend = bendRef.current;
        if (!bend || bend.pointerId !== event.pointerId) return;
        bendRef.current = null;
        if (bend.moved) {
          suppressClickRef.current = true;
          props.onBendCancel(bend.edgeId);
        }
      }}
      onClick={(event) => {
        const edge = hit(event.target)?.edge;
        if (!edge) return;
        event.stopPropagation();
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if (event.detail >= 2) props.onEdit(edge.id, { x: edge.x, y: edge.y });
        else props.onSelect(edge.id, event.shiftKey);
      }}
      onDoubleClick={(event) => {
        const edge = hit(event.target)?.edge;
        if (!edge) return;
        event.preventDefault();
        event.stopPropagation();
        props.onEdit(edge.id, { x: edge.x, y: edge.y });
      }}
      onContextMenu={(event) => {
        const edge = hit(event.target)?.edge;
        if (!edge) return;
        event.preventDefault();
        event.stopPropagation();
        props.onContextMenu(edge, event);
      }}
    >
      <SelectEdgeHitboxList
        edges={props.edges}
        selectedEdgeIds={props.selectedEdgeIds}
        weighted={props.weighted}
      />
    </div>
  );
}

const SelectEdgeHitboxList = memo(function SelectEdgeHitboxList({
  edges,
  selectedEdgeIds,
  weighted,
}: Pick<SelectEdgeHitboxesProps, "edges" | "selectedEdgeIds" | "weighted">) {
  return (
    <>
      <SelectEdgePaths edges={edges} />
      {edges.map((edge, index) => (
        <SelectEdgeLabelButton
          key={edge.id}
          edge={edge}
          index={index}
          selected={selectedEdgeIds.has(edge.id)}
          weighted={weighted}
        />
      ))}
    </>
  );
});

const SelectEdgePaths = memo(function SelectEdgePaths({
  edges,
}: Pick<SelectEdgeHitboxesProps, "edges">) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 z-[18] h-full w-full overflow-visible"
      aria-hidden="true"
    >
      {edges.map((edge, index) => (
        <SelectEdgePath key={edge.id} edge={edge} index={index} />
      ))}
    </svg>
  );
});

type EdgeHitboxProps = {
  index: number;
  edge: EdgeLabelHitbox;
};

const SelectEdgePath = memo(function SelectEdgePath({
  edge,
  index,
}: EdgeHitboxProps) {
  const path = createEdgeHitboxPath(edge);
  if (!path) return null;
  return (
    <path
      d={path}
      fill="none"
      pointerEvents="stroke"
      className="cursor-pointer touch-none stroke-transparent"
      strokeWidth="18"
      strokeLinecap="round"
      data-hit-index={index}
    />
  );
});

const SelectEdgeLabelButton = memo(function SelectEdgeLabelButton({
  edge,
  index,
  selected,
  weighted,
}: EdgeHitboxProps & { selected: boolean; weighted: boolean }) {
  const { messages } = useI18n();
  const { labelHeight = 0, labelWidth = 0 } = edge;
  const area = edgeLabelHitArea(edge);
  return (
    <button
      type="button"
      aria-label={messages.canvas.selectEdge(
        edge.sourceLabel,
        edge.targetLabel,
        edge.label,
        weighted,
      )}
      aria-pressed={selected}
      className="ge-select-edge-hitbox"
      style={{
        left: 0,
        top: 0,
        translate: `${edge.x}px ${edge.y}px`,
        // A mouse needs less room around the label than a finger.
        width: `min(${area.width}px, max(var(--edge-label-area), ${labelWidth}px))`,
        height: `min(${area.height}px, max(var(--edge-label-area), ${labelHeight}px))`,
      }}
      data-hit-index={index}
    />
  );
});

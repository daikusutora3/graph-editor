"use client";

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  memo,
  useLayoutEffect,
  useMemo,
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
  const propsRef = useRef(props);
  useLayoutEffect(() => {
    propsRef.current = props;
  });
  const bendRef = useRef<{
    captureElement: Element;
    edge: EdgeLabelHitbox;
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
      if (bend.moved) propsRef.current.onBendCancel(bend.edge.id);
    };
    // A second finger turns the drag into a pinch.
    window.addEventListener("pointerdown", cancelBend, true);
    return () => {
      window.removeEventListener("pointerdown", cancelBend, true);
      suppressClickRef.current = false;
      cancelBend();
    };
  }, []);

  const handlers = useMemo<EdgeHitboxHandlers>(
    () => ({
      onPointerDown: (edge, event) => {
        if (
          event.button !== 0 ||
          event.shiftKey ||
          event.metaKey ||
          event.ctrlKey ||
          isExtraFinger(event) ||
          propsRef.current.rangeSelectionActive
        ) {
          return;
        }

        bendRef.current = {
          captureElement: event.currentTarget,
          edge,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          bend: null,
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {}
      },
      onPointerMove: (edge, event) => {
        const bend = bendRef.current;

        if (!bend || bend.pointerId !== event.pointerId) {
          return;
        }

        if (
          !bend.moved &&
          Math.hypot(event.clientX - bend.startX, event.clientY - bend.startY) <
            4
        ) {
          return;
        }

        if (!bend.moved) {
          bend.moved = true;
          propsRef.current.onSelect(edge.id, false);
        }

        const bounds = (
          event.currentTarget.closest("svg") ?? event.currentTarget
        ).parentElement?.getBoundingClientRect();
        bend.bend = edgeBendFromRenderedPointer(
          edge,
          {
            x: event.clientX - (bounds?.left ?? 0),
            y: event.clientY - (bounds?.top ?? 0),
          },
          propsRef.current.getZoom(),
        );
        propsRef.current.onBendPreview(edge.id, bend.bend);
      },
      onPointerUp: (edge, event) => {
        const bend = bendRef.current;

        if (!bend || bend.pointerId !== event.pointerId) {
          return;
        }

        bendRef.current = null;
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {}

        if (bend.moved && bend.bend !== null) {
          suppressClickRef.current = true;
          propsRef.current.onBendCommit(edge.id, bend.bend);
        }
      },
      onPointerCancel: (edge, event) => {
        const bend = bendRef.current;

        if (!bend || bend.pointerId !== event.pointerId) {
          return;
        }

        bendRef.current = null;

        if (bend.moved) {
          suppressClickRef.current = true;
          propsRef.current.onBendCancel(edge.id);
        }
      },
      onPointerDownCapture: (_edge, event) => {
        propsRef.current.onRangeSelectionPointerDown(event);
      },
      onClick: (edge, event) => {
        event.stopPropagation();
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if (event.detail >= 2) {
          propsRef.current.onEdit(edge.id, { x: edge.x, y: edge.y });
          return;
        }
        propsRef.current.onSelect(edge.id, event.shiftKey);
      },
      onDoubleClick: (edge, event) => {
        event.preventDefault();
        event.stopPropagation();
        propsRef.current.onEdit(edge.id, { x: edge.x, y: edge.y });
      },
      onContextMenu: (edge, event) => {
        event.preventDefault();
        event.stopPropagation();
        propsRef.current.onContextMenu(edge, event);
      },
    }),
    [],
  );

  return (
    <div
      className="pointer-events-none absolute inset-0"
      inert={props.rangeSelectionActive}
    >
      <SelectEdgeHitboxList
        edges={props.edges}
        selectedEdgeIds={props.selectedEdgeIds}
        weighted={props.weighted}
        handlers={handlers}
      />
    </div>
  );
}

type EdgeHitboxHandlers = {
  onPointerDown: (
    edge: EdgeLabelHitbox,
    event: ReactPointerEvent<Element>,
  ) => void;
  onPointerMove: (
    edge: EdgeLabelHitbox,
    event: ReactPointerEvent<Element>,
  ) => void;
  onPointerUp: (
    edge: EdgeLabelHitbox,
    event: ReactPointerEvent<Element>,
  ) => void;
  onPointerCancel: (
    edge: EdgeLabelHitbox,
    event: ReactPointerEvent<Element>,
  ) => void;
  onPointerDownCapture: (
    edge: EdgeLabelHitbox,
    event: ReactPointerEvent<Element>,
  ) => void;
  onClick: (edge: EdgeLabelHitbox, event: ReactMouseEvent<Element>) => void;
  onDoubleClick: (
    edge: EdgeLabelHitbox,
    event: ReactMouseEvent<Element>,
  ) => void;
  onContextMenu: (
    edge: EdgeLabelHitbox,
    event: ReactMouseEvent<Element>,
  ) => void;
};

const SelectEdgeHitboxList = memo(function SelectEdgeHitboxList({
  edges,
  selectedEdgeIds,
  weighted,
  handlers,
}: Pick<SelectEdgeHitboxesProps, "edges" | "selectedEdgeIds" | "weighted"> & {
  handlers: EdgeHitboxHandlers;
}) {
  return (
    <>
      <SelectEdgePaths edges={edges} handlers={handlers} />
      {edges.map((edge) => (
        <SelectEdgeLabelButton
          key={edge.id}
          edge={edge}
          selected={selectedEdgeIds.has(edge.id)}
          weighted={weighted}
          handlers={handlers}
        />
      ))}
    </>
  );
});

const SelectEdgePaths = memo(function SelectEdgePaths({
  edges,
  handlers,
}: Pick<SelectEdgeHitboxesProps, "edges"> & {
  handlers: EdgeHitboxHandlers;
}) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 z-[18] h-full w-full overflow-visible"
      aria-hidden="true"
    >
      {edges.map((edge) => (
        <SelectEdgePath key={edge.id} edge={edge} handlers={handlers} />
      ))}
    </svg>
  );
});

type EdgeHitboxProps = {
  edge: EdgeLabelHitbox;
  handlers: EdgeHitboxHandlers;
};

function edgeHitboxEventProps(
  edge: EdgeLabelHitbox,
  handlers: EdgeHitboxHandlers,
) {
  return {
    onPointerDown: (event: ReactPointerEvent<Element>) =>
      handlers.onPointerDown(edge, event),
    onPointerMove: (event: ReactPointerEvent<Element>) =>
      handlers.onPointerMove(edge, event),
    onPointerUp: (event: ReactPointerEvent<Element>) =>
      handlers.onPointerUp(edge, event),
    onPointerCancel: (event: ReactPointerEvent<Element>) =>
      handlers.onPointerCancel(edge, event),
    onPointerDownCapture: (event: ReactPointerEvent<Element>) =>
      handlers.onPointerDownCapture(edge, event),
    onClick: (event: ReactMouseEvent<Element>) => handlers.onClick(edge, event),
    onDoubleClick: (event: ReactMouseEvent<Element>) =>
      handlers.onDoubleClick(edge, event),
    onContextMenu: (event: ReactMouseEvent<Element>) =>
      handlers.onContextMenu(edge, event),
  };
}

const SelectEdgePath = memo(function SelectEdgePath({
  edge,
  handlers,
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
      {...edgeHitboxEventProps(edge, handlers)}
    />
  );
});

const SelectEdgeLabelButton = memo(function SelectEdgeLabelButton({
  edge,
  selected,
  weighted,
  handlers,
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
      {...edgeHitboxEventProps(edge, handlers)}
    />
  );
});

"use client";

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
import type { NodeId } from "../core/graph/model";
import { useI18n } from "../i18n/I18nProvider";
import { focusRing } from "@/components/ui/control-styles";
import type { Messages } from "../i18n/messages";
import {
  nodeHitAreaSize,
  type NodeHitbox,
} from "../adapters/cytoscape/graph-canvas-hitboxes";
import type { CanvasPointer } from "./graph-canvas-types";

type EdgeNodeHitboxesProps = {
  nodes: NodeHitbox[];
  sourceNodeId: NodeId | null;
  onConnect: (nodeId: NodeId, continueFromTarget: boolean) => void;
  onContextMenu: (node: NodeHitbox, event: CanvasPointer) => void;
  onPointerEnter: (nodeId: NodeId) => void;
  onPointerLeave: (nodeId: NodeId, event: CanvasPointer) => void;
};

export const EdgeNodeHitboxes = memo(function EdgeNodeHitboxes({
  nodes,
  sourceNodeId,
  onConnect,
  onContextMenu,
  onPointerEnter,
  onPointerLeave,
}: EdgeNodeHitboxesProps) {
  const { messages } = useI18n();

  return (
    <>
      {nodes.map((node) => {
        const isSource = sourceNodeId === node.id;
        const nodeName = accessibleNodeName(node.label, messages);

        return (
          <button
            key={node.id}
            type="button"
            data-edge-node-hitbox="true"
            aria-label={
              isSource
                ? messages.canvas.sourceSelected(nodeName)
                : messages.canvas.connectEdgeTo(nodeName)
            }
            className={cn(
              "group pointer-events-auto absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-crosshair rounded-full",
              focusRing,
            )}
            style={{
              left: node.x,
              top: node.y,
              ...nodeHitAreaSize(node, "connect"),
            }}
            onPointerEnter={() => onPointerEnter(node.id)}
            onPointerLeave={(event) => onPointerLeave(node.id, event)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ")
                event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onConnect(node.id, event.shiftKey);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onContextMenu(node, event);
            }}
          >
            {isSource ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-[-1px] rounded-full border-[1.5px] border-dashed border-[var(--accent)]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-[-1px] rounded-full border-[1.5px] border-[var(--accent)] opacity-0 transition-opacity duration-150 group-hover:opacity-60"
              />
            )}
          </button>
        );
      })}
    </>
  );
});

type SelectNodeHitboxesProps = {
  selectedNodeIds: ReadonlySet<NodeId>;
  nodes: NodeHitbox[];
  rangeSelectionActive: boolean;
  onClick: (
    node: NodeHitbox,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => void;
  onContextMenu: (node: NodeHitbox, event: CanvasPointer) => void;
  onDoubleClick: (
    node: NodeHitbox,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerDown: (
    nodeId: NodeId,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onRangeSelectionPointerDown: (event: ReactPointerEvent<Element>) => boolean;
  onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

type NodeHitboxHandlers = Omit<
  SelectNodeHitboxesProps,
  "nodes" | "selectedNodeIds" | "rangeSelectionActive"
>;

export function SelectNodeHitboxes(props: SelectNodeHitboxesProps) {
  const propsRef = useRef(props);
  useLayoutEffect(() => {
    propsRef.current = props;
  });
  const handlers = useMemo<NodeHitboxHandlers>(
    () => ({
      onClick: (node, event) => propsRef.current.onClick(node, event),
      onContextMenu: (node, event) =>
        propsRef.current.onContextMenu(node, event),
      onDoubleClick: (node, event) =>
        propsRef.current.onDoubleClick(node, event),
      onPointerCancel: (event) => propsRef.current.onPointerCancel(event),
      onPointerDown: (nodeId, event) =>
        propsRef.current.onPointerDown(nodeId, event),
      onPointerMove: (event) => propsRef.current.onPointerMove(event),
      onPointerUp: (event) => propsRef.current.onPointerUp(event),
      onRangeSelectionPointerDown: (event) =>
        propsRef.current.onRangeSelectionPointerDown(event),
    }),
    [],
  );

  return (
    <div
      className="pointer-events-none absolute inset-0"
      inert={props.rangeSelectionActive}
    >
      <SelectNodeHitboxList
        nodes={props.nodes}
        selectedNodeIds={props.selectedNodeIds}
        handlers={handlers}
      />
    </div>
  );
}

const SelectNodeHitboxList = memo(function SelectNodeHitboxList({
  nodes,
  selectedNodeIds,
  handlers,
}: Pick<SelectNodeHitboxesProps, "nodes" | "selectedNodeIds"> & {
  handlers: NodeHitboxHandlers;
}) {
  return (
    <>
      {nodes.map((node) => (
        <SelectNodeButton
          key={node.id}
          node={node}
          selected={selectedNodeIds.has(node.id)}
          handlers={handlers}
        />
      ))}
    </>
  );
});

const SelectNodeButton = memo(function SelectNodeButton({
  node,
  selected,
  handlers,
}: {
  node: NodeHitbox;
  selected: boolean;
  handlers: NodeHitboxHandlers;
}) {
  const { messages } = useI18n();

  return (
    <button
      type="button"
      aria-label={messages.canvas.selectNode(
        accessibleNodeName(node.label, messages),
      )}
      aria-pressed={selected}
      className="ge-select-node-hitbox"
      style={{
        left: 0,
        top: 0,
        translate: `${node.x}px ${node.y}px`,
        ...nodeHitAreaSize(node, "select"),
      }}
      onPointerDown={(event) => {
        if (handlers.onRangeSelectionPointerDown(event)) {
          return;
        }

        event.stopPropagation();
        handlers.onPointerDown(node.id, event);
      }}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onClick={(event) => {
        event.stopPropagation();
        handlers.onClick(node, event);
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        handlers.onDoubleClick(node, event);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        handlers.onContextMenu(node, event);
      }}
    />
  );
});

function accessibleNodeName(label: string, messages: Messages) {
  return label
    ? messages.canvas.nodeName(label)
    : messages.canvas.unlabeledNode;
}

"use client";

import type React from "react";
import { useLayoutEffect, useRef, useState, useEffect } from "react";

import { useI18n } from "../i18n/I18nProvider";
import type { EdgeId, GraphModel, NodeId } from "../core/graph/model";
import type { SelectionState, RenderedPoint } from "../core/view/types";

import type { GraphContextMenuTarget } from "./graph-canvas-types";
import { ActionRow, Kbd } from "@/components/ui/controls";
import { readEditorChromeInsets } from "../adapters/browser/editor-chrome-insets";
import { menuFocusKeyDown } from "../ui/primitives/focus-navigation";
import { contextMenuPosition } from "./context-menu-position";
import {
  describeSelection,
  resolveSelectionActions,
} from "./selection-actions";
import { selectionForTarget } from "../shell/state/editor-selection";
import { cn } from "@/lib/utils";
import { menuStyle } from "@/components/ui/surfaces";

type GraphContextMenuProps = {
  target: GraphContextMenuTarget;
  graph: GraphModel;
  panelState?: "open" | "closing";
  selection: SelectionState;
  onClose: () => void;
  onEditNodeLabel: (nodeId: NodeId, position: RenderedPoint) => void;
  onEditEdgeValue: (edgeId: EdgeId, position: RenderedPoint) => void;
  onDeleteSelection: (selection: SelectionState) => void;
  onReverseEdges: (edgeIds: EdgeId[]) => void;
  onResetEdgeCurve: (edgeId: EdgeId) => void;
  onBendEdge: (edgeId: EdgeId, direction: -1 | 1) => void;
};

export function GraphContextMenu({
  target,
  graph,
  panelState = "open",
  selection,
  onClose,
  onEditNodeLabel,
  onEditEdgeValue,
  onDeleteSelection,
  onReverseEdges,
  onResetEdgeCurve,
  onBendEdge,
}: GraphContextMenuProps) {
  const { messages } = useI18n();
  const node =
    target.kind === "node"
      ? graph.nodes.find((item) => item.id === target.nodeId)
      : null;
  const edge =
    target.kind === "edge"
      ? graph.edges.find((item) => item.id === target.edgeId)
      : null;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPosition, setMenuPosition] = useState<RenderedPoint>(() => ({
    x: target.anchorRect.left,
    y: target.anchorRect.top,
  }));

  const restoreFocusRef = useRef<(() => void) | null>(null);

  useEffect(() => () => restoreFocusRef.current?.(), []);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      )
        onClose();
    };
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const canvas = menu?.parentElement;

    if (!menu || !canvas) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    menu.querySelector<HTMLElement>("[role='menuitem']")?.focus({
      preventScroll: true,
    });
    restoreFocusRef.current = () => {
      if (
        previouslyFocused?.isConnected &&
        (document.activeElement === document.body ||
          menu.contains(document.activeElement))
      ) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };

    const nextPosition = contextMenuPosition(
      target.anchorRect,
      { width: menu.offsetWidth, height: menu.offsetHeight },
      { width: canvas.clientWidth, height: canvas.clientHeight },
      readEditorChromeInsets(canvas, { includeCanvasControls: true }),
    );

    setMenuPosition((current) =>
      current.x === nextPosition.x && current.y === nextPosition.y
        ? current
        : nextPosition,
    );
  }, [target]);

  const deleteSelection = selectionForTarget(target, selection, "context");
  const actions = resolveSelectionActions(graph, deleteSelection, messages);
  const several =
    deleteSelection.nodeIds.length + deleteSelection.edgeIds.length > 1;
  const description = describeSelection(graph, deleteSelection, messages);
  const runAction = (id: (typeof actions)[number]["id"]) => {
    switch (id) {
      case "edit":
        if (target.kind === "node" && node) {
          onEditNodeLabel(node.id, { x: target.x, y: target.y });
        } else if (target.kind === "edge" && edge) {
          onEditEdgeValue(edge.id, { x: target.x, y: target.y });
        }
        return;
      case "reverse":
        onReverseEdges(deleteSelection.edgeIds);
        onClose();
        return;
      case "reset-curve":
        if (deleteSelection.edgeIds[0]) {
          onResetEdgeCurve(deleteSelection.edgeIds[0]);
        }
        onClose();
        return;
      case "bend-left":
      case "bend-right":
        if (deleteSelection.edgeIds[0]) {
          onBendEdge(deleteSelection.edgeIds[0], id === "bend-left" ? -1 : 1);
        }
        return;
      case "delete":
        onDeleteSelection(deleteSelection);
        onClose();
    }
  };

  return (
    <div
      ref={menuRef}
      data-panel-state={panelState}
      className={cn(
        menuStyle.surface,
        "ge-context-menu pointer-events-auto absolute z-[95] flex max-h-[calc(100%-1rem)] w-[min(14rem,calc(100%-1rem))] flex-col gap-0.5 overflow-y-auto text-control text-[var(--text)]",
      )}
      style={{
        left: menuPosition.x,
        top: menuPosition.y,
      }}
      role="menu"
      aria-label={description}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
          return;
        }

        menuFocusKeyDown(event);
      }}
    >
      {/* One item is highlighted beside the menu; several need naming. */}
      {several ? (
        <span className="px-2.5 py-1 text-xs text-[var(--muted)]">
          {description}
        </span>
      ) : null}
      {(target.kind === "node" && node) || (target.kind === "edge" && edge)
        ? actions.map(({ id, icon: Icon, label, kbd, danger }, index) => (
            <MenuButton
              key={id}
              danger={danger}
              divider={danger && index > 0}
              icon={<Icon className="size-icon-sm" aria-hidden="true" />}
              kbd={kbd}
              label={label}
              onClick={() => runAction(id)}
            />
          ))
        : null}
    </div>
  );
}

function MenuButton({
  icon,
  label,
  kbd,
  danger,
  divider,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  kbd?: string;
  danger?: boolean;
  divider?: boolean;
  onClick: () => void;
}) {
  return (
    <>
      {divider ? (
        <div className="my-1 h-px bg-[var(--hair)]" aria-hidden="true" />
      ) : null}
      <ActionRow
        role="menuitem"
        density="menu"
        icon={icon}
        tone={danger ? "danger" : "neutral"}
        trailing={kbd ? <Kbd>{kbd}</Kbd> : undefined}
        onClick={onClick}
      >
        {label}
      </ActionRow>
    </>
  );
}

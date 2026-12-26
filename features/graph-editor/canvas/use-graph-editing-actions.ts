"use client";

import type { Core } from "cytoscape";
import { useCallback, type RefObject } from "react";
import { readGraphViewportPan } from "../adapters/cytoscape/cytoscape-coordinates";
import {
  measureNodeWidth,
  withMeasuredNodeGeometry,
} from "../adapters/browser/node-geometry";
import { readCanvasPalette } from "../adapters/cytoscape/graph-canvas-viewport";
import type { NodeId, GraphIntent, GraphModel } from "../core/graph/model";
import {
  findNodeCreationPosition,
  createGraphNodeAtPosition,
} from "./graph-canvas-node-creation";
import { readEditorChromeInsets } from "../adapters/browser/editor-chrome-insets";
import { nanoid } from "nanoid";
import { addEdgeCommand } from "../core/graph/graph-intents";
import type {
  EdgeDraft,
  EditorLayout,
  SelectionState,
} from "../core/view/types";
import type { CommandResult } from "../shell/state/history-atoms";
import { resolveEdgeCreation } from "./graph-canvas-edge-creation";
import type { EditorMode } from "../shell/state/editor-state";

type Position = { x: number; y: number };

export function useGraphEditingActions({
  containerRef,
  cyRef,
  layout,
  mode,
  setSelection,
  edgeDraft,
  executeCommand,
  graph,
  setEdgeDraft,
  showEditFeedback,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  cyRef: RefObject<Core | null>;
  layout: EditorLayout;
  mode: EditorMode;
  setSelection: (selection: SelectionState) => void;
  edgeDraft: EdgeDraft;
  executeCommand: (command: GraphIntent) => CommandResult;
  graph: GraphModel;
  setEdgeDraft: (draft: EdgeDraft) => void;
  showEditFeedback: (nodeIds: NodeId[]) => void;
}) {
  const addNodeAtGraphPosition = useCallback(
    (position: Position) => {
      const node = createGraphNodeAtPosition(executeCommand, position);
      if (node) showEditFeedback([node.id]);
      return node;
    },
    [executeCommand, showEditFeedback],
  );

  const addNodeInView = useCallback(
    (actionHeight: number) => {
      const cy = cyRef.current;
      if (!cy || cy.destroyed() || mode !== "node") return null;
      const palette = readCanvasPalette();
      const position = findNodeCreationPosition(
        withMeasuredNodeGeometry(graph, palette),
        {
          width: cy.width(),
          height: cy.height(),
          pan: readGraphViewportPan(cy),
          zoom: cy.zoom(),
        },
        layout,
        {
          nodeSize: palette.nodeSize,
          actionHeight,
          viewportInsets: containerRef.current
            ? readEditorChromeInsets(containerRef.current)
            : undefined,
          newNodeWidth: measureNodeWidth(
            graph.settings.showNodeLabels
              ? String(graph.nodes.length + graph.settings.indexBase)
              : "",
            palette,
          ),
        },
      );
      if (!position) return null;
      const node = addNodeAtGraphPosition(position);
      if (node) setSelection({ nodeIds: [node.id], edgeIds: [] });
      return node;
    },
    [
      addNodeAtGraphPosition,
      containerRef,
      cyRef,
      layout,
      graph,
      mode,
      setSelection,
    ],
  );

  const drawEdgeFromNode = useCallback(
    (targetNodeId: NodeId, continueFromTarget = false) => {
      const result = resolveEdgeCreation({
        model: graph,
        draft: edgeDraft,
        targetNodeId,
        continueFromTarget,
      });

      if (result.kind === "create-edge") {
        const edgeId = nanoid();

        const outcome = executeCommand(
          addEdgeCommand({
            id: edgeId,
            source: result.source,
            target: result.target,
            weight: graph.settings.weighted ? "1" : undefined,
          }),
        );
        if (outcome.status !== "applied") return;
        showEditFeedback([result.source, result.target]);
      }

      setEdgeDraft(result.nextDraft);
    },
    [edgeDraft, executeCommand, graph, setEdgeDraft, showEditFeedback],
  );

  return { addNodeAtGraphPosition, addNodeInView, drawEdgeFromNode };
}

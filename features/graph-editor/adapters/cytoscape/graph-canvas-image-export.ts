"use client";

import type { MutableRefObject } from "react";
import { useMemo } from "react";
import type { Core } from "cytoscape";
import { decodeCytoscapeId, getCytoscapeElement } from "./cytoscape-ids";

import type { GraphCanvasExportOptions } from "../../core/view/types";
import type { SelectionState } from "../../core/view/types";
import {
  exportImageErrorCode,
  IMAGE_EXPORT_ERROR,
  nextAnimationFrame,
  readExportBackground,
  syncCytoscapeSelection,
} from "./graph-canvas-viewport";
import { withCytoscapeBatch } from "./cytoscape-batch";
import { awaitAbortable } from "../browser/abortable";

type GraphImageExportOptions = {
  cyRef: MutableRefObject<Core | null>;
  selectionRef: MutableRefObject<SelectionState>;
  suppressSelectionSyncRef: MutableRefObject<boolean>;
  edgeSourceNodeIdRef?: MutableRefObject<string | null>;
};

export function useGraphImageExport({
  cyRef,
  selectionRef,
  suppressSelectionSyncRef,
  edgeSourceNodeIdRef,
}: GraphImageExportOptions) {
  return useMemo(
    () =>
      createGraphImageExporter({
        cyRef,
        selectionRef,
        suppressSelectionSyncRef,
        edgeSourceNodeIdRef,
      }),
    [cyRef, selectionRef, suppressSelectionSyncRef, edgeSourceNodeIdRef],
  );
}

export function createGraphImageExporter({
  cyRef,
  selectionRef,
  suppressSelectionSyncRef,
  edgeSourceNodeIdRef,
}: GraphImageExportOptions) {
  let tail = Promise.resolve();
  return (detail: GraphCanvasExportOptions): Promise<Blob> => {
    const cy = cyRef.current;
    const result = tail.then(() => render(cy, detail));
    tail = result.then(
      () => {},
      () => {},
    );
    return awaitAbortable(result, detail.signal);
  };

  async function render(cy: Core | null, detail: GraphCanvasExportOptions) {
    detail.signal?.throwIfAborted();
    if (!cy || cyRef.current !== cy || cy.destroyed()) {
      throw new Error("Graph canvas is not ready");
    }

    let shouldRestoreSelectionState = false;
    let edgeSourceIds: string[] = [];
    const previouslySuppressed = suppressSelectionSyncRef.current;

    try {
      if (cy.elements().length === 0) {
        throw new Error(IMAGE_EXPORT_ERROR.emptyGraph);
      }

      edgeSourceIds = cy
        .nodes(".edge-source")
        .map((node) => decodeCytoscapeId(node.id()));

      suppressSelectionSyncRef.current = true;

      if (!detail.includeSelection) {
        shouldRestoreSelectionState = true;
        cy.elements(":selected").unselect();
        cy.nodes(".edge-source").removeClass("edge-source");
      }

      await awaitAbortable(
        Promise.resolve(document.fonts?.ready),
        detail.signal,
      );
      await awaitAbortable(nextAnimationFrame(), detail.signal);
      detail.signal?.throwIfAborted();
      if (cyRef.current !== cy || cy.destroyed()) {
        throw new Error("Graph canvas is not ready");
      }

      withCytoscapeBatch(cy, () => {
        if (detail.includeSelection)
          syncCytoscapeSelection(cy, selectionRef.current);
        else {
          cy.elements(":selected").unselect();
          cy.nodes(".edge-source").removeClass("edge-source");
        }
      });

      const background = readExportBackground(detail.background);
      const blob = await withLabelBackground(cy, background, () =>
        cy.png({
          output: "blob-promise",
          full: detail.scope !== "viewport",
          scale:
            detail.scope === "natural" || detail.scope === "natural-fixed"
              ? cy.zoom()
              : undefined,
          maxWidth: detail.maxWidth,
          maxHeight: detail.maxHeight,
          bg: background,
        }),
      );
      detail.signal?.throwIfAborted();
      return blob;
    } catch (error) {
      if (detail.signal?.aborted) throw detail.signal.reason;
      throw new Error(exportImageErrorCode(error), { cause: error });
    } finally {
      try {
        if (
          shouldRestoreSelectionState &&
          cyRef.current === cy &&
          !cy.destroyed()
        ) {
          withCytoscapeBatch(cy, () => {
            const currentSourceIds = edgeSourceNodeIdRef
              ? edgeSourceNodeIdRef.current
                ? [edgeSourceNodeIdRef.current]
                : []
              : edgeSourceIds;
            cy.nodes(".edge-source").removeClass("edge-source");
            currentSourceIds.forEach((id) =>
              getCytoscapeElement(cy, id).addClass("edge-source"),
            );
          });
        }

        if (cyRef.current === cy && !cy.destroyed()) {
          withCytoscapeBatch(cy, () => {
            syncCytoscapeSelection(cy, selectionRef.current);
          });
        }
      } finally {
        suppressSelectionSyncRef.current = previouslySuppressed;
      }
    }
  }
}

/**
 * Edge labels cover their line with the canvas color, which shows as a box on
 * the plain background of an image. This gives them that background instead.
 * Cytoscape draws the image before `cy.png` returns, so the canvas on screen
 * never changes.
 */
function withLabelBackground<T>(
  cy: Core,
  background: string | undefined,
  draw: () => T,
): T {
  const labelled = cy.edges().filter((edge) => Boolean(edge.data("label")));
  if (!background || labelled.empty()) return draw();

  withCytoscapeBatch(cy, () => {
    labelled.style("text-background-color", background);
  });
  try {
    return draw();
  } finally {
    withCytoscapeBatch(cy, () => {
      labelled.removeStyle("text-background-color");
    });
  }
}

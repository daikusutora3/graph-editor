"use client";

import type { Core } from "cytoscape";
import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";

import { readViewportSignature } from "../adapters/cytoscape/graph-canvas-lifecycle";
import type { GraphModel } from "../core/graph/model";

/** The graph and view right after a fit beside an open panel. */
export type PanelFit = {
  nodes: GraphModel["nodes"];
  viewport: string;
  /** Goes back to the view before, where that was not a fit of its own. */
  restore?: () => void;
};

const PRESS_EVENTS = ["pointerdown", "pointerup", "pointercancel"] as const;
const GRAPH_ELEMENTS =
  "[data-selection-hitboxes], [data-edge-node-hitbox='true']";

/**
 * Gives a graph that was moved beside a panel the whole canvas once the panel
 * closes. The view stays put when the user has moved it, changed the graph, or
 * closed the panel by pressing a vertex or edge.
 */
export function useRefitAfterPanel({
  cyRef,
  fitView,
  graph,
  panelFitRef,
  panelOpen,
}: {
  cyRef: MutableRefObject<Core | null>;
  fitView: () => void;
  graph: GraphModel;
  panelFitRef: MutableRefObject<PanelFit | null>;
  panelOpen: boolean;
}) {
  const pressRef = useRef<EventTarget | null>(null);
  const latestRef = useRef({ fitView, graph });
  latestRef.current = { fitView, graph };

  useEffect(() => {
    if (panelOpen) {
      pressRef.current = null;
      // On window, so the press is known before the panel closes itself.
      const track = (event: PointerEvent) => {
        pressRef.current = event.type === "pointerdown" ? event.target : null;
      };
      PRESS_EVENTS.forEach((type) =>
        window.addEventListener(type, track, true),
      );
      return () =>
        PRESS_EVENTS.forEach((type) =>
          window.removeEventListener(type, track, true),
        );
    }

    if (!panelFitRef.current) return;

    const refit = () => {
      const fit = panelFitRef.current;
      const cy = cyRef.current;
      const latest = latestRef.current;
      panelFitRef.current = null;
      if (
        cy &&
        !cy.destroyed() &&
        latest.graph.nodes === fit?.nodes &&
        readViewportSignature(cy) === fit.viewport
      )
        (fit.restore ?? latest.fitView)();
    };
    const press = pressRef.current;
    if (!press) {
      refit();
      return;
    }
    if (press instanceof Element && press.closest(GRAPH_ELEMENTS)) {
      panelFitRef.current = null;
      return;
    }

    // Moving the graph under a held pointer would change what the press does.
    let frame = 0;
    const onRelease = (event: PointerEvent) => {
      stop();
      if (event.type === "pointerup") frame = requestAnimationFrame(refit);
    };
    const stop = () => {
      window.removeEventListener("pointerup", onRelease, true);
      window.removeEventListener("pointercancel", onRelease, true);
      cancelAnimationFrame(frame);
    };
    window.addEventListener("pointerup", onRelease, true);
    window.addEventListener("pointercancel", onRelease, true);
    return stop;
  }, [cyRef, panelFitRef, panelOpen]);
}

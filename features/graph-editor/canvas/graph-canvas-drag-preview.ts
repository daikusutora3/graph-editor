import type { Core } from "cytoscape";
import { computeRoutingInWorker } from "../compute/worker-client";
import { createRoutingJobTask } from "../compute/routing-interaction";
import { runTaskSlice } from "../compute/run-in-slices";
import type { EdgeId, GraphModel, NodeId } from "../core/graph/model";
import type {
  EdgeRoutingMeta,
  EdgeRoutingOptions,
} from "../core/layout/edge-routing";
import {
  prepareCytoscapeRouting,
  applyCytoscapeRoutingMeta,
} from "../adapters/cytoscape/cytoscape-routing";
import { withCytoscapeBatch } from "../adapters/cytoscape/cytoscape-batch";
import { refreshCytoscapeGeometry } from "../adapters/cytoscape/graph-canvas-geometry-refresh";

type Routes = ReadonlyMap<EdgeId, EdgeRoutingMeta>;

export type DragPreviewOptions = {
  edgeRoutingOptions: EdgeRoutingOptions;
  acceptRoutingMeta: (
    model: GraphModel,
    meta: Map<EdgeId, EdgeRoutingMeta>,
  ) => void;
  graph: GraphModel;
  updateRenderedHitboxes: (cy: Core) => void;
};

// Limit background work while the pointer is moving, but always route the
// last position immediately on release.
function routingInterval(cost: number) {
  return Math.min(400, Math.max(80, cost * 3));
}

export function createDragPreview({
  graph,
  edgeRoutingOptions,
  acceptRoutingMeta,
  updateRenderedHitboxes,
}: DragPreviewOptions) {
  let baseline: Routes = new Map();
  let movedIds: ReadonlySet<NodeId> = new Set();
  let revision = 0;
  let startedAt = 0;
  let lastCost = 0;
  let active: AbortController | null = null;
  let routingTimer: number | null = null;
  let routingFrame: number | null = null;
  let dragFrame: number | null = null;
  let hitboxFrame: number | null = null;

  function stopRouting() {
    active?.abort();
    active = null;
    if (routingFrame !== null) window.cancelAnimationFrame(routingFrame);
    if (dragFrame !== null) window.cancelAnimationFrame(dragFrame);
    if (routingTimer !== null) window.clearTimeout(routingTimer);
    routingFrame = dragFrame = routingTimer = null;
  }

  function cancel() {
    stopRouting();
    if (hitboxFrame !== null) window.cancelAnimationFrame(hitboxFrame);
    hitboxFrame = null;
    baseline = new Map();
    movedIds = new Set();
  }

  function begin(routes: Routes, nodeIds: ReadonlySet<NodeId>) {
    baseline = routes;
    movedIds = nodeIds;
    startedAt = 0;
  }

  function scheduleHitboxes(cy: Core) {
    if (hitboxFrame !== null) return;
    hitboxFrame = window.requestAnimationFrame(() => {
      hitboxFrame = null;
      if (!cy.destroyed()) updateRenderedHitboxes(cy);
    });
  }

  function applyRoutes(
    cy: Core,
    model: GraphModel,
    routes: Map<EdgeId, EdgeRoutingMeta>,
  ) {
    refreshCytoscapeGeometry(
      withCytoscapeBatch(cy, () => applyCytoscapeRoutingMeta(cy, routes)),
    );
    acceptRoutingMeta(model, routes);
  }

  function restore(cy: Core, original: Map<EdgeId, EdgeRoutingMeta>) {
    cancel();
    applyRoutes(cy, graph, original);
    updateRenderedHitboxes(cy);
  }

  function scheduleRouting(cy: Core, delay: number) {
    if (routingTimer !== null) return;
    routingTimer = window.setTimeout(
      () => {
        routingTimer = null;
        sync(cy, true);
      },
      Math.max(0, delay),
    );
  }

  function sync(cy: Core, force = false) {
    if (cy.destroyed()) return;
    scheduleHitboxes(cy);
    if (!graph.edges.length || edgeRoutingOptions.mode !== "quality" || active)
      return;
    const now = performance.now();
    const delay = routingInterval(lastCost) - (now - startedAt);
    if (!force && delay > 0) {
      scheduleRouting(cy, delay);
      return;
    }
    if (routingTimer !== null) window.clearTimeout(routingTimer);
    routingTimer = null;
    startedAt = now;

    const controller = new AbortController();
    active = controller;
    const requestedRevision = revision;
    const { positioned, measured, options, interaction } =
      prepareCytoscapeRouting(cy, graph, edgeRoutingOptions, {
        movedNodeIds: movedIds,
        previousMeta: baseline,
      });
    const task = createRoutingJobTask(measured, options, interaction);
    let cost = 0;

    function finish(routes: Map<EdgeId, EdgeRoutingMeta>) {
      active = null;
      lastCost = cost;
      baseline = routes;
      // A result for an older position can seed the next request, but it
      // must never replace the visible curve for the current position.
      if (revision !== requestedRevision) {
        scheduleRouting(cy, routingInterval(cost) - (performance.now() - now));
        return;
      }
      applyRoutes(cy, positioned, routes);
      scheduleHitboxes(cy);
    }

    // The worker may be unavailable. Yield the main thread between short
    // slices of the same routing task in that case.
    function advance() {
      routingFrame = null;
      if (cy.destroyed() || controller.signal.aborted) return;
      const start = performance.now();
      const step = runTaskSlice(task, start);
      cost += performance.now() - start;
      if (step.done) finish(step.value);
      else routingFrame = window.requestAnimationFrame(advance);
    }

    const start = performance.now();
    void computeRoutingInWorker(
      measured,
      options,
      controller.signal,
      interaction,
    ).then((routes) => {
      if (cy.destroyed() || controller.signal.aborted) return;
      if (!routes) return advance();
      cost = performance.now() - start;
      finish(routes);
    });
  }

  function schedule(cy: Core) {
    revision++;
    if (dragFrame !== null) return;
    dragFrame = window.requestAnimationFrame(() => {
      dragFrame = null;
      sync(cy);
    });
  }

  function flush(cy: Core) {
    stopRouting();
    sync(cy, true);
  }

  return { begin, schedule, flush, cancel, restore };
}

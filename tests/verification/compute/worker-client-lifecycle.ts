import { createStore } from "jotai";
import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
  computeRoutingInWorker,
} from "@/features/graph-editor/compute/worker-client";
import type { ComputeRequest } from "@/features/graph-editor/compute/worker-protocol";
import { uninstallStorageFlushListeners } from "@/features/graph-editor/adapters/browser/stored-graph";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { createMoveNodesCommand } from "@/features/graph-editor/core/graph/graph-intents";
import { createManualLayoutCommand } from "@/features/graph-editor/layouts/manual-layouts";
import { resolveNodeOverlaps } from "@/features/graph-editor/layouts/resolve-node-overlaps";
import {
  applyManualLayoutAtom,
  layoutPendingAtom,
} from "@/features/graph-editor/shell/state/editor-actions";
import {
  graphAtom,
  syncExternalGraphAtom,
} from "@/features/graph-editor/shell/state/graph-atoms";
import {
  historyAtom,
  undoAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { model } from "@/tests/fixtures/worker-model";
import {
  runWorkerCases,
  type FakeWorker,
} from "@/tests/fixtures/worker-client-harness";

await runWorkerCases(
  import.meta.url,
  ["normal", "response-error", "event-error", "event-message-error"],
  async ({ scenario, expect, workers, events, pagehideListeners, clock }) => {
    const first = computeLayoutInWorker(model, "force");
    const second = computeOverlapsInWorker(model);
    const active = workers[0]!;
    const firstRequest = active.messages[0]! as Extract<
      ComputeRequest,
      { id: number }
    >;
    if (
      scenario === "response-error" ||
      scenario === "event-error" ||
      scenario === "event-message-error"
    ) {
      if (scenario === "response-error")
        active.emit({
          id: firstRequest.id,
          error: "unsupported kernel ABI",
          failure: "permanent",
        });
      else if (scenario === "event-message-error") active.onmessageerror!();
      else active.onerror!();
      expect(
        (await first) === null && (await second) === null && active.terminated,
        "Worker errors settle all pending requests and terminate the Worker",
      );
      expect(
        (await computeLayoutInWorker(model, "force")) === null &&
          workers.length === 1,
        "failed Workers are not repeatedly created before recovery is allowed",
      );
      clock.now = 1000;
      if (scenario === "response-error") {
        expect(
          (await computeLayoutInWorker(model, "force")) === null &&
            workers.length === 1,
          "permanent ABI failures are not retried after the cooldown",
        );
      } else {
        const retry = computeOverlapsInWorker(model);
        const replacement = workers.at(-1)!;
        const request = replacement.messages.at(-1)! as Extract<
          ComputeRequest,
          { id: number }
        >;
        replacement.emit({
          id: request.id,
          result: resolveNodeOverlaps(model),
        });
        expect(
          (await retry) !== null && workers.length === 2,
          "Worker event errors recover after the cooldown",
        );
        events.dispatchEvent(new Event("pagehide"));
      }
      return;
    }
    const secondRequest = active.messages[1]! as Extract<
      ComputeRequest,
      { id: number }
    >;
    const expectedOverlap = resolveNodeOverlaps(model);
    active.emit({ id: secondRequest.id, result: expectedOverlap });
    active.emit({
      id: firstRequest.id,
      result: createManualLayoutCommand(model, "force"),
      kernels: { force_layout: 2 },
    });
    expect(
      JSON.stringify(await second) === JSON.stringify(expectedOverlap) &&
        (await first) !== null &&
        workers.length === 1,
      "out-of-order responses settle the matching IDs in a shared Worker",
    );
    expect(
      performance.getEntriesByName("graph-compute:layout:worker").length ===
        1 &&
        performance.getEntriesByName("graph-compute:layout:wasm").length ===
          1 &&
        (
          performance.getEntriesByName(
            "graph-compute:layout:wasm:force_layout",
          )[0] as PerformanceMark
        ).detail.calls === 2 &&
        performance.getEntriesByName("graph-compute:overlap:wasm").length === 0,
      "only actual kernel calls create Wasm marks, with their exact counts",
    );
    const jsOnly = computeLayoutInWorker(model, "line");
    const interactive = workers.at(-1)!;
    const jsOnlyRequest = interactive.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    interactive.emit({
      id: jsOnlyRequest.id,
      result: createManualLayoutCommand(model, "line"),
    });
    await jsOnly;
    expect(
      performance.getEntriesByName("graph-compute:layout:worker").length ===
        1 &&
        performance.getEntriesByName("graph-compute:layout:wasm").length ===
          0 &&
        performance.getEntriesByName("graph-compute:layout:wasm:force_layout")
          .length === 0,
      "a newer JS-only job clears older Rust evidence while marking Worker completion",
    );
    const aborted = new AbortController();
    aborted.abort();
    const messageCount = active.messages.length;
    expect(
      (await computeLayoutInWorker(
        model,
        "force",
        undefined,
        aborted.signal,
      )) === null && active.messages.length === messageCount,
      "already-aborted calls never submit work",
    );
    const controller = new AbortController();
    const cancelled = computeLayoutInWorker(
      model,
      "force",
      undefined,
      controller.signal,
    );
    const cancelledRequest = active.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    controller.abort();
    expect(
      (await cancelled) === null && active.terminated,
      "aborting heavy work resolves immediately and releases its occupied Worker",
    );
    const routes = new Map([
      [
        "ab",
        {
          bowPx: 16,
          duplicate: false,
          loopDirectionDeg: -45,
          loopSweepDeg: 70,
          controlPointDistancesPx: [16],
          controlPointWeights: [0.5],
        },
      ],
    ]);
    const routed = computeRoutingInWorker(
      model,
      {
        mode: "quality",
        previousMeta: routes,
        rerouteEdgeIds: new Set(["ab"]),
      },
      undefined,
      { previousNodes: [model.nodes[0]!], movedNodeIds: new Set(["a"]) },
    );
    const routedRequest = interactive.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    active.emit({
      id: cancelledRequest.id,
      result: createManualLayoutCommand(model, "force"),
    });
    interactive.emit({ id: routedRequest.id, result: routes });
    const result = await routed;
    expect(
      result instanceof Map &&
        JSON.stringify([...result]) === JSON.stringify([...routes]),
      "late cancelled responses cannot replace newer routing results",
    );
    expect(
      routedRequest.job.kind === "routing" &&
        routedRequest.job.options.rerouteEdgeIds instanceof Set,
      "routing options retain Maps and Sets across the transport",
    );
    expect(
      routedRequest.job.kind === "routing" &&
        routedRequest.job.interaction?.movedNodeIds.has("a") === true &&
        "previousNodes" in routedRequest.job.interaction &&
        routedRequest.job.interaction.previousNodes.length === 1 &&
        !Object.hasOwn(routedRequest.job.interaction, "nodes"),
      "client sends only the old moved nodes alongside the moved-node Set",
    );

    const empty = createEmptyGraphModel();
    const emptyResults = [
      computeLayoutInWorker(empty, "grid"),
      computeOverlapsInWorker(empty),
      computeRoutingInWorker(empty, {}),
    ];
    const emptyHeavy = workers.at(-1)!;
    const emptyGridRequest = interactive.messages.at(-2)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    const emptyOverlapRequest = emptyHeavy.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    const emptyRoutingRequest = interactive.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    interactive.emit({
      id: emptyGridRequest.id,
      result: createManualLayoutCommand(empty, "grid"),
    });
    emptyHeavy.emit({
      id: emptyOverlapRequest.id,
      result: resolveNodeOverlaps(empty),
    });
    interactive.emit({ id: emptyRoutingRequest.id, result: new Map() });
    expect(
      (await Promise.all(emptyResults)).every(
        (emptyResult) => emptyResult !== null,
      ) &&
        !interactive.terminated &&
        !emptyHeavy.terminated,
      "result validation accepts empty position maps and routing Maps for an empty graph",
    );

    await verifyEditor(emptyHeavy);
    const hidden = computeLayoutInWorker(model, "force");
    events.dispatchEvent(new Event("pagehide"));
    expect(
      (await hidden) === null &&
        workers.every((transport) => transport.terminated),
      "pagehide terminates both lanes and settles pending requests",
    );
    const beforeResume = workers.length;
    const resumed = computeOverlapsInWorker(model);
    const replacement = workers.at(-1)!;
    const replacementRequest = replacement.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;

    active.emit({
      id: replacementRequest.id,
      error: "late transport error",
      failure: "permanent",
    });
    active.onerror!();
    active.onmessageerror!();
    expect(
      !replacement.terminated,
      "events from a terminated Worker cannot stop its replacement",
    );
    replacement.emit({ id: replacementRequest.id, result: expectedOverlap });
    expect(
      JSON.stringify(await resumed) === JSON.stringify(expectedOverlap) &&
        workers.length === beforeResume + 1,
      "returning to the page can recreate a usable Worker",
    );
    const afterStaleEvent = computeOverlapsInWorker(model);
    const afterStaleRequest = replacement.messages.at(-1)! as Extract<
      ComputeRequest,
      { id: number }
    >;
    replacement.emit({ id: afterStaleRequest.id, result: expectedOverlap });
    expect(
      JSON.stringify(await afterStaleEvent) ===
        JSON.stringify(expectedOverlap) && workers.length === beforeResume + 1,
      "stale Worker errors do not disable future computation or trigger recreation",
    );
    expect(
      pagehideListeners.size === 1,
      "Worker recreation does not accumulate pagehide listeners",
    );
    events.dispatchEvent(new Event("pagehide"));

    async function verifyEditor(transport: FakeWorker) {
      const store = createStore();
      const input = {
        ...model,
        nodes: model.nodes.map(
          ({ measuredWidth: _width, measuredHeight: _height, ...node }) => node,
        ),
      };
      store.set(syncExternalGraphAtom, input);
      const force = store.set(applyManualLayoutAtom, "force");
      const request = latestJob();
      expect(
        store.get(layoutPendingAtom) && request.job.kind === "layout",
        "editor displays pending state while the Worker computes force layout",
      );
      transport.emit({
        id: request.id,
        result: createManualLayoutCommand(request.job.model, "force"),
      });
      expect(
        (await force).status === "applied" &&
          !store.get(layoutPendingAtom) &&
          store.get(historyAtom).length === 1,
        "Worker force results commit once and clear pending state",
      );
      expect(
        !/measured(?:Width|Height)/.test(JSON.stringify(store.get(graphAtom))),
        "transient measured geometry does not enter the persisted editor model",
      );
      store.set(undoAtom);
      expect(
        JSON.stringify(store.get(graphAtom)) === JSON.stringify(input),
        "Worker layout remains undoable",
      );
      const spread = store.set(applyManualLayoutAtom, "spread");
      const overlapRequest = latestJob();
      const overlap = resolveNodeOverlaps(overlapRequest.job.model);
      transport.emit({ id: overlapRequest.id, result: overlap });
      const spreadResult = await spread;
      expect(
        spreadResult.status === "applied" &&
          "overlap" in spreadResult &&
          spreadResult.overlap?.remainingPairs === 0,
        "Worker overlap results retain status metadata for the editor",
      );
      const stale = store.set(applyManualLayoutAtom, "force");
      const staleRequest = latestJob();
      store.set(syncExternalGraphAtom, store.get(graphAtom));
      const unchanged = store.get(graphAtom);
      const history = store.get(historyAtom);
      transport.emit({
        id: staleRequest.id,
        result: createMoveNodesCommand("stale", { a: { x: 999, y: 999 } }),
      });
      expect(
        (await stale).status === "rejected" &&
          store.get(graphAtom) === unchanged &&
          store.get(historyAtom) === history,
        "external revision changes reject stale Worker results without history changes",
      );
      const superseded = store.set(applyManualLayoutAtom, "force");
      store.set(applyManualLayoutAtom, "line");
      expect(
        (await superseded).status === "rejected" &&
          !store.get(layoutPendingAtom),
        "new synchronous layouts cancel old Worker requests",
      );
      const older = store.set(applyManualLayoutAtom, "force");
      const newer = store.set(applyManualLayoutAtom, "force");
      const newerRequest = latestJob();
      expect(
        (await older).status === "rejected" && store.get(layoutPendingAtom),
        "older cancellation cannot clear newer pending state",
      );
      transport.emit({
        id: newerRequest.id,
        result: createManualLayoutCommand(newerRequest.job.model, "force"),
      });
      await newer;
      expect(
        !store.get(layoutPendingAtom),
        "latest Worker completion clears pending state",
      );
      store.set(syncExternalGraphAtom, input);
      uninstallStorageFlushListeners();
      function latestJob() {
        transport = workers.findLast(
          (candidate) =>
            !candidate.terminated && candidate.name === "graph-compute-heavy",
        )!;
        return transport.messages.at(-1)! as Extract<
          ComputeRequest,
          { id: number }
        >;
      }
    }
  },
);

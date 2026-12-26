import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
  computeRoutingInWorker,
} from "@/features/graph-editor/compute/worker-client";
import type { ComputeRequest } from "@/features/graph-editor/compute/worker-protocol";
import { createManualLayoutCommand } from "@/features/graph-editor/layouts/manual-layouts";
import { routeMeta } from "@/tests/fixtures/route-examples";
import { bounded } from "@/tests/fixtures/real-compute-workers";
import { model } from "@/tests/fixtures/worker-model";
import { runWorkerCases } from "@/tests/fixtures/worker-client-harness";

const sparseControls: number[] = [];
sparseControls.length = 1;
const invalidReplies: Record<
  string,
  {
    kind: "layout" | "overlap" | "routing";
    result?: unknown;
    delta?: unknown;
  }
> = {
  "result-layout-wrong-intent": {
    kind: "layout",
    result: {
      type: "delete-selection",
      selection: { nodeIds: ["a"], edgeIds: [] },
    },
  },
  "result-layout-nonfinite-position": {
    kind: "layout",
    result: {
      type: "move-nodes",
      label: "Layout",
      after: { a: { x: Infinity, y: 0 } },
    },
  },
  "result-overlap-position": {
    kind: "overlap",
    result: {
      status: "resolved",
      remainingPairs: 0,
      positions: { a: { x: 10 } },
    },
  },
  "result-overlap-summary": {
    kind: "overlap",
    result: { status: "ready", remainingPairs: -1, positions: {} },
  },
  "result-routing-object": { kind: "routing", result: {} },
  "result-routing-null-route": {
    kind: "routing",
    result: new Map([["ab", null]]),
  },
  "result-routing-unequal-controls": {
    kind: "routing",
    result: new Map([
      ["ab", { ...routeMeta(10), controlPointWeights: [0.25, 0.75] }],
    ]),
  },
  "result-routing-sparse-controls": {
    kind: "routing",
    result: new Map([
      ["ab", { ...routeMeta(10), controlPointDistancesPx: sparseControls }],
    ]),
  },
  "result-routing-nonfinite": {
    kind: "routing",
    result: new Map([["ab", { ...routeMeta(10), bowPx: NaN }]]),
  },
  "result-routing-delta-array": {
    kind: "routing",
    delta: [["ab", routeMeta(10)]],
  },
  "result-routing-delta-undefined": {
    kind: "routing",
    delta: new Map([["ab", undefined]]),
  },
};

await runWorkerCases(
  import.meta.url,
  [
    "response-null",
    "response-missing-result",
    "response-null-diagnostics",
    "response-array-diagnostics",
    ...Object.keys(invalidReplies),
  ],
  async ({ scenario, expect, workers, pagehideListeners, clock }) => {
    const invalid = Object.hasOwn(invalidReplies, scenario)
      ? invalidReplies[scenario]
      : undefined;
    if (invalid) {
      const controller = new AbortController();
      const first =
        invalid.kind === "layout"
          ? computeLayoutInWorker(model, "force", undefined, controller.signal)
          : invalid.kind === "overlap"
            ? computeOverlapsInWorker(model, controller.signal)
            : computeRoutingInWorker(
                model,
                { previousMeta: new Map([["ab", routeMeta(10)]]) },
                controller.signal,
                {
                  previousNodes: [model.nodes[0]!],
                  movedNodeIds: new Set(["a"]),
                },
              );
      const other = computeOverlapsInWorker(model);
      const active = workers[0]!;
      const request = active.messages[0]! as Extract<
        ComputeRequest,
        { id: number }
      >;
      active.emitRaw({
        id: request.id,
        ...("delta" in invalid
          ? { routingDelta: invalid.delta }
          : { result: invalid.result }),
        kernels: { routing_node_collisions: 3 },
      });
      controller.abort();
      const results = await bounded(
        Promise.all([first, other]),
        "invalid job result completion",
        5_000,
      );
      expect(
        results.every((result) => result === null) &&
          active.terminated &&
          pagehideListeners.size === 0,
        `${scenario}: invalid job results release every pending request and fall back`,
      );
      expect(
        !performance
          .getEntriesByType("mark")
          .some((entry) => entry.name.startsWith("graph-compute:")),
        `${scenario}: incompatible results cannot create Worker or Rust success marks`,
      );
      clock.now = 100_000;
      expect(
        (await computeOverlapsInWorker(model)) === null &&
          workers.length === (invalid.kind === "routing" ? 2 : 1),
        `${scenario}: an incompatible protocol is not retried`,
      );
      return;
    }
    const controller = new AbortController();
    const first = computeLayoutInWorker(
      model,
      "force",
      undefined,
      controller.signal,
    );
    const second = computeOverlapsInWorker(model);
    const active = workers[0]!;
    const request = active.messages[0]! as Extract<
      ComputeRequest,
      { id: number }
    >;
    const malformed =
      scenario === "response-null"
        ? null
        : scenario === "response-missing-result"
          ? { id: request.id, kernels: {} }
          : {
              id: request.id,
              result: createManualLayoutCommand(model, "force"),
              kernels: scenario === "response-null-diagnostics" ? null : [],
            };
    try {
      active.emitRaw(malformed);
    } catch {
      expect(false, "malformed response exceptions cannot escape the client");
    }
    controller.abort();
    const settled = await bounded(
      Promise.all([first, second]),
      "malformed responses must settle every pending request",
      5_000,
    );
    expect(
      settled.every((result) => result === null) &&
        active.terminated &&
        pagehideListeners.size === 0,
      "invalid response data, results and diagnostics fall back and release the Worker",
    );
    expect(
      !performance
        .getEntriesByType("mark")
        .some((entry) => entry.name.startsWith("graph-compute:")),
      "malformed replies do not create Worker or Rust success marks",
    );
    clock.now = 100_000;
    expect(
      (await computeOverlapsInWorker(model)) === null && workers.length === 1,
      "protocol failures remain unavailable instead of retrying an incompatible transport",
    );
  },
);

import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
  computeRoutingInWorker,
} from "@/features/graph-editor/compute/worker-client";
import type { ComputeRequest } from "@/features/graph-editor/compute/worker-protocol";
import type { EdgeRoutingMeta } from "@/features/graph-editor/core/layout/edge-routing";
import {
  restoreRoutingDelta,
  type RoutingDelta,
} from "@/features/graph-editor/compute/routing-result";
import { routeMeta } from "@/tests/fixtures/route-examples";
import { model } from "@/tests/fixtures/worker-model";
import {
  runWorkerCases,
  type FakeWorker,
} from "@/tests/fixtures/worker-client-harness";

await runWorkerCases(
  import.meta.url,
  ["routing-delta", "routing-delta-error", "routing-delta-wrong-job"],
  async ({ scenario, expect, workers, events, pagehideListeners, clock }) => {
    const firstBaseline = new Map([
      ["ab", routeMeta(10)],
      ["bc", routeMeta(20)],
      ["removed", routeMeta(30)],
    ]);
    const secondBaseline = new Map([
      ["ab", routeMeta(110)],
      ["bc", routeMeta(120)],
      ["ac", routeMeta(130)],
    ]);
    const firstSnapshot = new Map(firstBaseline);
    const secondSnapshot = new Map(secondBaseline);
    const interaction = {
      previousNodes: [model.nodes[0]!],
      movedNodeIds: new Set(["a"]),
    };
    const routingModel = {
      ...model,
      edges: [...model.edges, { id: "ac", source: "a", target: "c" }],
    };
    const submit = (
      baseline: ReadonlyMap<string, EdgeRoutingMeta>,
      signal?: AbortSignal,
    ) =>
      computeRoutingInWorker(
        routingModel,
        { mode: "quality", previousMeta: baseline },
        signal,
        interaction,
      );
    const requestFor = (transport: FakeWorker) =>
      transport.messages.at(-1)! as Extract<ComputeRequest, { id: number }>;
    if (scenario !== "routing-delta") {
      const malformed =
        scenario === "routing-delta-error"
          ? submit(firstBaseline)
          : computeLayoutInWorker(model, "force");
      const active = workers[0]!;
      const malformedRequest = requestFor(active);
      const other = computeOverlapsInWorker(model);
      active.emit({
        id: malformedRequest.id,
        routingDelta: new Map([["missing", null]]),
        kernels: { routing_node_collisions: 1 },
      });
      expect(
        (await malformed) === null &&
          (await other) === null &&
          active.terminated,
        "missing baselines and unexpected delta jobs fall back and settle concurrent work",
      );
      expect(
        !performance
          .getEntriesByType("mark")
          .some((entry) => entry.name.startsWith("graph-compute:")),
        "a failed restoration must not mark Worker or Rust computation as successful",
      );
      clock.now = 100_000;
      expect(
        (await computeRoutingInWorker(model, {}, undefined, interaction)) ===
          null &&
          workers.length === (scenario === "routing-delta-error" ? 2 : 1) &&
          pagehideListeners.size === 0,
        "malformed delta responses disable their transport and release listeners",
      );
      return;
    }

    const first = submit(firstBaseline);
    const active = workers[0]!;
    const firstRequest = requestFor(active);
    const second = submit(secondBaseline);
    const secondRequest = requestFor(active);
    firstBaseline.clear();
    firstBaseline.set("ab", routeMeta(999));
    secondBaseline.set("bc", routeMeta(999));
    const firstDelta: RoutingDelta = new Map([
      ["bc", null],
      ["ac", routeMeta(50)],
      ["ab", null],
    ]);
    const secondDelta: RoutingDelta = new Map([
      ["ac", null],
      ["ab", null],
      ["bc", routeMeta(150)],
    ]);
    active.emit({ id: secondRequest.id, routingDelta: secondDelta });
    active.emit({ id: firstRequest.id, routingDelta: firstDelta });
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(
      firstResult instanceof Map &&
        secondResult instanceof Map &&
        JSON.stringify([...firstResult]) ===
          JSON.stringify([...restoreRoutingDelta(firstDelta, firstSnapshot)]) &&
        JSON.stringify([...secondResult]) ===
          JSON.stringify([...restoreRoutingDelta(secondDelta, secondSnapshot)]),
      "out-of-order deltas restore against each request's submitted baseline despite later Map replacement",
    );
    expect(
      firstResult?.get("ab") === firstSnapshot.get("ab") &&
        secondResult?.get("ab") === secondSnapshot.get("ab") &&
        !firstResult?.has("removed"),
      "request baselines retain their own route identity and never resurrect deleted keys",
    );

    const controller = new AbortController();
    const cancelled = submit(firstSnapshot, controller.signal);
    const cancelledRequest = requestFor(active);
    controller.abort();
    performance.clearMarks();
    const replacement = submit(secondSnapshot);
    const replacementRequest = requestFor(active);
    active.emit({
      id: cancelledRequest.id,
      routingDelta: new Map([["missing", null]]),
      kernels: { routing_node_collisions: 99 },
    });
    expect(
      (await cancelled) === null &&
        !active.terminated &&
        performance.getEntriesByType("mark").length === 0,
      "late cancelled deltas are ignored without decoding or creating success marks",
    );
    active.emit({ id: replacementRequest.id, routingDelta: secondDelta });
    const replacementResult = await replacement;
    expect(
      replacementResult instanceof Map &&
        JSON.stringify([...replacementResult]) ===
          JSON.stringify([...restoreRoutingDelta(secondDelta, secondSnapshot)]),
      "late cancelled replies cannot alter the newer routing result",
    );
    events.dispatchEvent(new Event("pagehide"));
    expect(
      pagehideListeners.size === 0,
      "delta requests leave no pagehide listeners after shutdown",
    );
  },
);

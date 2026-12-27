/* eslint-disable no-await-in-loop -- Each invalid-input case verifies that no host state was allocated. */
import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
  computeRoutingInWorker,
} from "@/features/graph-editor/compute/worker-client";
import { hasComputeJobCoordinates } from "@/features/graph-editor/compute/worker-input";
import { installWorker } from "@/tests/fixtures/worker-client-harness";
import { stubProperties } from "@/tests/fixtures/stub-properties";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { GRAPH_MAX_ABS_COORDINATE } from "@/features/graph-editor/core/graph/graph-coordinates";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Worker lanes");
const model = {
  ...createEmptyGraphModel(),
  nodes: [{ id: "a", label: "A", order: 0, x: 0, y: 0 }],
};
const {
  clock,
  events,
  pagehideListeners: listeners,
  workers,
  heavyWorker,
  stats,
  faults,
  restore,
} = installWorker(expect);
const timers = new Map<number, () => void>();
let timerId = 0;
const restoreTimers = stubProperties(globalThis, {
  setTimeout(callback: () => void) {
    const id = ++timerId;
    timers.set(id, callback);
    return id;
  },
  clearTimeout: (id: number) => timers.delete(id),
});

function trackedAbort() {
  const controller = new AbortController();
  const attached = new Set<EventListenerOrEventListenerObject>();
  let removed = 0;
  const add = controller.signal.addEventListener.bind(controller.signal);
  const remove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions,
  ) => {
    attached.add(listener);
    add(type, listener, options);
  }) as typeof add;
  controller.signal.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
  ) => {
    attached.delete(listener);
    removed++;
    remove(type, listener);
  }) as typeof remove;
  return {
    controller,
    attached,
    get removed() {
      return removed;
    },
  };
}
const layout = {
  type: "move-nodes" as const,
  label: "Layout",
  after: { a: { x: 10, y: 20 } },
};
const overlap = {
  status: "resolved" as const,
  remainingPairs: 0,
  positions: { a: { x: 30, y: 40 } },
};
function dispose() {
  events.dispatchEvent(new Event("pagehide"));
}
function interactive() {
  return workers.findLast(
    (worker) => worker.name === "graph-compute" && !worker.terminated,
  )!;
}

try {
  for (const x of [
    NaN,
    Infinity,
    -Infinity,
    1e308,
    GRAPH_MAX_ABS_COORDINATE + 1,
  ]) {
    const invalid = { ...model, nodes: [{ ...model.nodes[0], x }] };
    expect(
      (await computeLayoutInWorker(invalid, "force")) === null &&
        (await computeOverlapsInWorker(invalid)) === null &&
        (await computeRoutingInWorker(invalid, {})) === null,
      "all client jobs reject unsupported coordinates before starting a Worker",
    );
    expect(
      (await computeRoutingInWorker(model, {}, undefined, {
        previousNodes: invalid.nodes,
        movedNodeIds: new Set(["a"]),
      })) === null,
      "previous interaction positions respect the coordinate boundary",
    );
  }
  expect(
    workers.length === 0 && timers.size === 0,
    "invalid input allocates no Worker or timeout",
  );
  expect(
    hasComputeJobCoordinates({
      kind: "overlap",
      model: {
        ...model,
        nodes: [
          {
            ...model.nodes[0],
            x: GRAPH_MAX_ABS_COORDINATE,
            y: -GRAPH_MAX_ABS_COORDINATE,
          },
        ],
      },
    }),
    "the shared coordinate boundary remains inclusive",
  );
  const sparse = Array.from(model.nodes);
  sparse.length = 2;
  expect(
    !hasComputeJobCoordinates({
      kind: "overlap",
      model: { ...model, nodes: sparse },
    }),
    "sparse position arrays cannot bypass validation",
  );
  const aborted = new AbortController();
  aborted.abort();
  expect(
    (await computeLayoutInWorker(model, "force", undefined, aborted.signal)) ===
      null && workers.length === 0,
    "pre-aborted requests allocate nothing",
  );

  const a = trackedAbort();
  const b = trackedAbort();
  const first = computeLayoutInWorker(
    model,
    "force",
    undefined,
    a.controller.signal,
  );
  const retainedModel = structuredClone(model);
  retainedModel.edges.push({
    id: "unused-loop",
    source: "a",
    target: "a",
    label: "topology is irrelevant to overlap resolution",
  });
  const retained = computeOverlapsInWorker(retainedModel, b.controller.signal);
  const routing = computeRoutingInWorker(model, {});
  const original = heavyWorker();
  const light = interactive();
  const retainedId = original.request().id;
  const originalTimers = new Set(timers.keys());
  expect(
    original.request().job.model.edges.length === 0 &&
      retainedModel.edges.length === 1 &&
      original.request().job.model.settings.showNodeLabels ===
        retainedModel.settings.showNodeLabels &&
      original.request().job.model.settings.snapToGrid ===
        retainedModel.settings.snapToGrid,
    "overlap transport omits unused edges while retaining display settings and source ownership",
  );
  retainedModel.nodes[0].x = 123;
  expect(
    workers.length === 2 &&
      original.messages.length === 2 &&
      light.messages.length === 1,
    "force and overlap share the heavy lane; routing owns a separate lane",
  );
  a.controller.abort();
  expect(
    (await first) === null && original.terminated && a.attached.size === 0,
    "aborting an in-flight heavy job releases its owner and listeners immediately",
  );
  const replacement = heavyWorker();
  expect(
    replacement !== original &&
      replacement.request().id === retainedId &&
      replacement.request().job.model.nodes[0].x === 0 &&
      replacement.request().job.model.edges.length === 0 &&
      timers.size === 2 &&
      [...timers.keys()].every((id) => originalTimers.has(id)) &&
      b.attached.size === 1,
    "parallel heavy jobs replay with their original input snapshot, IDs, deadlines and abort listener",
  );
  original.emit({ id: retainedId, result: overlap });
  original.onerror?.();
  original.onmessageerror?.();
  light.emit({ id: retainedId, result: overlap });
  expect(
    !replacement.terminated && timers.size === 2,
    "late old-owner replies/errors and cross-lane replies cannot settle or fail replacement work",
  );
  light.emit({ id: light.request().id, result: new Map() });
  expect(
    (await routing) instanceof Map && !replacement.terminated,
    "interactive completion does not wait for replayed heavy work",
  );
  replacement.emit({ id: retainedId, result: overlap });
  expect(
    JSON.stringify(await retained) === JSON.stringify(overlap) &&
      b.attached.size === 0 &&
      timers.size === 0,
    "only the replacement owns the retained result and cleanup",
  );
  const beforeWarm = workers.length;
  const warm = computeLayoutInWorker(model, "force");
  replacement.emit({ id: replacement.request().id, result: layout });
  expect(
    JSON.stringify(await warm) === JSON.stringify(layout) &&
      workers.length === beforeWarm,
    "completed heavy Workers stay warm for subsequent operations",
  );

  const inputAbort = trackedAbort();
  const badInput = computeOverlapsInWorker(model, inputAbort.controller.signal);
  const badId = replacement.request().id;
  const concurrentLayout = computeLayoutInWorker(model, "force");
  const concurrentId = replacement.request().id;
  const concurrentRouting = computeRoutingInWorker(model, {});
  const concurrentRoutingId = light.request().id;
  replacement.emit({
    id: badId,
    error: "Unsupported result coordinates",
    failure: "input",
  });
  expect(
    (await badInput) === null &&
      inputAbort.attached.size === 0 &&
      timers.size === 2 &&
      !replacement.terminated &&
      !light.terminated,
    "input-dependent failure completes only its job and cleans its timer/listener without stopping healthy lanes",
  );
  replacement.emit({ id: concurrentId, result: layout });
  light.emit({ id: concurrentRoutingId, result: new Map() });
  expect(
    (await concurrentLayout) !== null &&
      (await concurrentRouting) instanceof Map &&
      timers.size === 0,
    "concurrent jobs still complete after another job's input-dependent failure",
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    const unsupported = computeOverlapsInWorker(model);
    replacement.emit({
      id: replacement.request().id,
      error: "Unsupported graph coordinates",
      failure: "input",
    });
    expect(
      (await unsupported) === null && workers.length === beforeWarm,
      "repeated unsupported input does not consume the retry budget or allocate replacement Workers",
    );
  }
  const afterInputFailure = computeOverlapsInWorker(model);
  replacement.emit({ id: replacement.request().id, result: overlap });
  expect(
    (await afterInputFailure) !== null && workers.length === beforeWarm,
    "normal work immediately reuses the warm owner after input failure",
  );

  const c = trackedAbort();
  const d = trackedAbort();
  const third = computeLayoutInWorker(
    model,
    "force",
    undefined,
    c.controller.signal,
  );
  const fourth = computeOverlapsInWorker(model, d.controller.signal);
  c.controller.abort();
  expect((await third) === null, "an initializing heavy job can be cancelled");
  const replayed = heavyWorker();
  d.controller.abort();
  expect(
    (await fourth) === null &&
      replayed.terminated &&
      !light.terminated &&
      timers.size === 0 &&
      d.attached.size === 0,
    "a retained request aborts its replacement owner rather than its original Worker",
  );
  const lightAbort = trackedAbort();
  const cancelledRouting = computeRoutingInWorker(
    model,
    {},
    lightAbort.controller.signal,
  );
  const cancelledRoutingId = light.request().id;
  lightAbort.controller.abort();
  expect(
    (await cancelledRouting) === null &&
      !light.terminated &&
      "cancel" in light.messages.at(-1)! &&
      lightAbort.attached.size === 0,
    "light abort preserves the warm lane and sends cooperative cancellation",
  );
  light.emit({ id: cancelledRoutingId, result: new Map() });
  const newHeavy = computeLayoutInWorker(model, "force");
  const newLight = computeRoutingInWorker(model, {});
  const disposingHeavy = heavyWorker();
  disposingHeavy.throwOnTerminate = true;
  dispose();
  expect(
    (await newHeavy) === null &&
      (await newLight) === null &&
      timers.size === 0 &&
      listeners.size === 0 &&
      workers.every((worker) => worker.terminated),
    "pagehide settles both lanes even when host termination throws",
  );
  expect(
    stats.maxLive === 2,
    "cancellation replacement never retains more than two Workers",
  );

  const failA = trackedAbort();
  const failedReplayAbort = trackedAbort();
  const interrupted = computeLayoutInWorker(
    model,
    "force",
    undefined,
    failA.controller.signal,
  );
  const failedReplay = computeOverlapsInWorker(
    model,
    failedReplayAbort.controller.signal,
  );
  const failedLight = computeRoutingInWorker(model, {});
  faults.construction = true;
  failA.controller.abort();
  faults.construction = false;
  expect(
    (await interrupted) === null &&
      (await failedReplay) === null &&
      (await failedLight) === null &&
      timers.size === 0 &&
      listeners.size === 0 &&
      failedReplayAbort.removed === 1,
    "replacement construction failure settles every pending fallback and releases both lanes",
  );
  expect(
    (await computeLayoutInWorker(model, "force")) === null,
    "transport failure retains the retry cooldown",
  );
  clock.now += 1000;
  const recovery = computeLayoutInWorker(model, "force");
  const recoveredWorker = heavyWorker();
  recoveredWorker.emit({ id: recoveredWorker.request().id, result: layout });
  expect(
    (await recovery) !== null,
    "a cancellation replacement failure can recover without permanently disabling Workers",
  );

  const timeoutAbort = trackedAbort();
  const timeoutFirst = computeLayoutInWorker(
    model,
    "force",
    undefined,
    timeoutAbort.controller.signal,
  );
  const expired = computeOverlapsInWorker(model);
  const lastDeadline = [...timers.values()].at(-1)!;
  timeoutAbort.controller.abort();
  expect(
    (await timeoutFirst) === null,
    "timeout fixture replaces the original owner",
  );
  lastDeadline();
  expect(
    (await expired) === null &&
      timers.size === 0 &&
      workers.every((worker) => worker.terminated),
    "replay keeps the original timeout and expires the replacement safely",
  );
  clock.now += 1000;
  const finalA = trackedAbort();
  const finalCancelled = computeLayoutInWorker(
    model,
    "force",
    undefined,
    finalA.controller.signal,
  );
  const finalRetained = computeOverlapsInWorker(model);
  const finalLight = computeRoutingInWorker(model, {});
  faults.send = true;
  finalA.controller.abort();
  faults.send = false;
  expect(
    (await finalCancelled) === null &&
      (await finalRetained) === null &&
      (await finalLight) === null &&
      timers.size === 0 &&
      listeners.size === 0,
    "replacement send failure drains pending requests and original timers",
  );
} finally {
  dispose();
  restoreTimers();
  restore();
}
finish();

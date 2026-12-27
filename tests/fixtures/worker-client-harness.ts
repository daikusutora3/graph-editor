import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type {
  ComputeRequest,
  ComputeResponse,
  ComputeValue,
} from "@/features/graph-editor/compute/worker-protocol";
import type { RustKernelCalls } from "@/features/graph-editor/compute/rust-kernel";
import type { RoutingDelta } from "@/features/graph-editor/compute/routing-result";
import { computeOverlapsInWorker } from "@/features/graph-editor/compute/worker-client";
import { resolveNodeOverlaps } from "@/features/graph-editor/layouts/resolve-node-overlaps";
import { model } from "./worker-model";
import { stubProperties } from "./stub-properties";
import { createVerification } from "@/tests/verification/assertions";

// Each scenario changes global browser objects and the client singleton.
// Only install the fake environment in an isolated child process.
export async function runWorkerCases<Case extends string>(
  url: string,
  scenarios: readonly Case[],
  verify: (
    test: ReturnType<typeof installWorker> & { scenario: Case },
  ) => Promise<void>,
) {
  const { expect, finish } = createVerification("Worker client");
  const childCase = process.argv[2];
  if (childCase) {
    const scenario = scenarios.find((name) => name === childCase);
    if (!scenario) throw new Error(`Unknown Worker scenario: ${childCase}`);
    const host = installWorker(expect, scenario);
    try {
      await verify({ scenario, ...host });
    } finally {
      host.restore();
    }
  } else {
    for (const scenario of scenarios) {
      const result = spawnSync("bun", [fileURLToPath(url), scenario], {
        encoding: "utf8",
        timeout: 10_000,
      });
      expect(
        result.status === 0,
        `${scenario}: ${result.stdout.trim()} ${result.stderr.trim()}`,
      );
    }
  }
  finish();
}

export function installWorker(
  expect: ReturnType<typeof createVerification>["expect"],
  scenario?: string,
) {
  const clock = { now: 0 };
  const restoreClock = stubProperties(performance, { now: () => clock.now });
  const events = new EventTarget();
  const pagehideListeners = new Set<EventListenerOrEventListenerObject>();
  const fakeWindow = {
    addEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject,
    ) {
      if (type === "pagehide") pagehideListeners.add(listener);
      events.addEventListener(type, listener);
    },
    removeEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject,
    ) {
      if (type === "pagehide") pagehideListeners.delete(listener);
      events.removeEventListener(type, listener);
    },
    dispatchEvent: events.dispatchEvent.bind(events),
    localStorage: { getItem: () => null, setItem: () => {} },
    setTimeout,
    clearTimeout,
  };
  const faults = { construction: false, send: false };
  const stats = { maxLive: 0 };
  const workers: FakeWorker[] = [];
  class FakeWorker {
    name: string | undefined;
    messages: ComputeRequest[] = [];
    onmessage: ((event: MessageEvent<ComputeResponse>) => void) | null = null;
    onerror: (() => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminated = false;
    throwOnCancel = false;
    throwOnTerminate = false;
    constructor(url: URL, options: WorkerOptions) {
      if (faults.construction)
        throw new Error("temporary construction failure");
      if (scenario === "constructor")
        throw new DOMException("worker construction denied", "SecurityError");
      expect(
        url.pathname.endsWith("graph-compute.worker.ts") &&
          options.type === "module",
        "client creates the bundled module Worker",
      );
      workers.push(this);
      stats.maxLive = Math.max(
        stats.maxLive,
        workers.filter((worker) => !worker.terminated).length,
      );
      this.name = options.name;
    }
    postMessage(request: ComputeRequest) {
      if (faults.send) throw new Error("temporary send failure");
      if (scenario === "send-error")
        throw new DOMException("message not cloneable", "DataCloneError");
      if (
        (scenario === "transient-send" && workers.length === 1) ||
        (this.throwOnCancel && "cancel" in request)
      )
        throw new Error("transport failure");
      this.messages.push(structuredClone(request));
    }
    terminate() {
      this.terminated = true;
      if (this.throwOnTerminate) throw new Error("host disposal failure");
    }
    request(index = -1) {
      const request = this.messages.at(index);
      if (!request || !("id" in request))
        throw new Error("Missing submitted job");
      return request;
    }
    emit(
      response:
        | { id: number; result: ComputeValue; kernels?: RustKernelCalls }
        | { id: number; routingDelta: RoutingDelta; kernels?: RustKernelCalls }
        | Extract<ComputeResponse, { error: string }>,
    ) {
      this.emitRaw(
        "error" in response ? response : { kernels: {}, ...response },
      );
    }
    emitRaw(response: unknown) {
      this.onmessage?.({
        data: structuredClone(response),
      } as MessageEvent<ComputeResponse>);
    }
  }
  const restoreGlobals = stubProperties(globalThis, {
    window: fakeWindow,
    document: Object.assign(new EventTarget(), {
      documentElement: {},
      createElement: () => ({ getContext: () => null }),
    }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    Worker: FakeWorker,
  });
  function heavyWorker() {
    const active = workers.findLast(
      (worker) => worker.name === "graph-compute-heavy" && !worker.terminated,
    );
    if (!active) throw new Error("Missing active heavy Worker");
    return active;
  }
  async function expectOverlapRecovery(workerCount: number, message: string) {
    const pending = computeOverlapsInWorker(model);
    const replacement = heavyWorker();
    replacement.emit({
      id: replacement.request().id,
      result: resolveNodeOverlaps(model),
    });
    expect((await pending) !== null && workers.length === workerCount, message);
    return replacement;
  }
  function restore() {
    restoreGlobals();
    restoreClock();
  }
  return {
    events,
    pagehideListeners,
    workers,
    clock,
    expect,
    faults,
    stats,
    expectOverlapRecovery,
    heavyWorker,
    restore,
  };
}

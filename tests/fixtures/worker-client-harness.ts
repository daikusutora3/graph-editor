import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type {
  ComputeRequest,
  ComputeResponse,
  ComputeValue,
} from "@/features/graph-editor/compute/worker-protocol";
import type { RustKernelCalls } from "@/features/graph-editor/compute/rust-kernel";
import type { RoutingDelta } from "@/features/graph-editor/compute/routing-result";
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
    await verify({ scenario, ...installWorker(scenario, expect) });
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

export type FakeWorker = ReturnType<typeof installWorker>["workers"][number];

function installWorker(
  scenario: string,
  expect: ReturnType<typeof createVerification>["expect"],
) {
  const clock = { now: 0 };
  Object.defineProperty(performance, "now", {
    configurable: true,
    value: () => clock.now,
  });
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
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: fakeWindow,
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      documentElement: {},
      createElement: () => ({ getContext: () => null }),
    }),
  });
  Object.defineProperty(globalThis, "getComputedStyle", {
    configurable: true,
    value: () => ({ getPropertyValue: () => "" }),
  });
  const workers: FakeWorker[] = [];
  class FakeWorker {
    name: string | undefined;
    messages: ComputeRequest[] = [];
    onmessage: ((event: MessageEvent<ComputeResponse>) => void) | null = null;
    onerror: (() => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminated = false;
    throwOnCancel = false;
    constructor(url: URL, options: WorkerOptions) {
      if (scenario === "constructor")
        throw new DOMException("worker construction denied", "SecurityError");
      expect(
        url.pathname.endsWith("graph-compute.worker.ts") &&
          options.type === "module",
        "client creates the bundled module Worker",
      );
      workers.push(this);
      this.name = options.name;
    }
    postMessage(request: ComputeRequest) {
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
  Object.defineProperty(globalThis, "Worker", {
    configurable: true,
    value: FakeWorker,
  });

  return { events, pagehideListeners, workers, clock, expect };
}

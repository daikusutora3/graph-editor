import {
  computeLayoutInWorker,
  computeOverlapsInWorker,
} from "@/features/graph-editor/compute/worker-client";
import type { ComputeRequest } from "@/features/graph-editor/compute/worker-protocol";
import { createManualLayoutCommand } from "@/features/graph-editor/layouts/manual-layouts";
import { resolveNodeOverlaps } from "@/features/graph-editor/layouts/resolve-node-overlaps";
import { bounded } from "@/tests/fixtures/real-compute-workers";
import { model } from "@/tests/fixtures/worker-model";
import { runWorkerCases } from "@/tests/fixtures/worker-client-harness";

await runWorkerCases(
  import.meta.url,
  [
    "constructor",
    "transient-response",
    "transient-send",
    "retry-limit",
    "send-error",
    "abort-error",
    "timeout",
    "diagnostic-mark-error",
    "diagnostic-clear-error",
    "cleanup-error",
  ],
  async ({ scenario, expect, workers, events, pagehideListeners, clock }) => {
    if (scenario.startsWith("diagnostic-")) {
      const originalMark = performance.mark.bind(performance);
      const originalClear = performance.clearMarks.bind(performance);
      const failingMethod =
        scenario === "diagnostic-mark-error" ? "mark" : "clearMarks";
      Object.defineProperty(performance, failingMethod, {
        configurable: true,
        value: () => {
          throw new Error("instrumentation unavailable");
        },
      });
      const first = computeLayoutInWorker(model, "force");
      const second = computeOverlapsInWorker(model);
      const active = workers[0]!;
      const firstRequest = active.messages[0]! as Extract<
        ComputeRequest,
        { id: number }
      >;
      const secondRequest = active.messages[1]! as Extract<
        ComputeRequest,
        { id: number }
      >;
      const command = createManualLayoutCommand(model, "force");
      try {
        active.emit({
          id: firstRequest.id,
          result: command,
          kernels: { force_layout: 2 },
        });
        expect(
          JSON.stringify(
            await bounded(first, "diagnostic fault completion", 5_000),
          ) === JSON.stringify(command) && !active.terminated,
          "optional instrumentation exceptions retain completed results and their transport",
        );
      } finally {
        Object.defineProperty(performance, "mark", {
          configurable: true,
          value: originalMark,
        });
        Object.defineProperty(performance, "clearMarks", {
          configurable: true,
          value: originalClear,
        });
      }
      active.emit({
        id: secondRequest.id,
        result: resolveNodeOverlaps(model),
      });
      expect(
        (await second) !== null && workers.length === 1 && !active.terminated,
        "diagnostic failure leaves concurrent work and the retry budget intact",
      );
      const failed = computeOverlapsInWorker(model);
      active.onerror!();
      expect(
        (await failed) === null,
        "a later transport fault still falls back",
      );
      clock.now = 1000;
      const recovered = computeOverlapsInWorker(model);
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
        (await recovered) !== null && workers.length === 2,
        "instrumentation faults do not disable recovery after an actual transport fault",
      );
      events.dispatchEvent(new Event("pagehide"));
      expect(
        pagehideListeners.size === 0,
        "instrumentation faults leave no pagehide listeners after shutdown",
      );
      return;
    }

    if (scenario === "cleanup-error") {
      const signal = {
        aborted: false,
        addEventListener: () => {},
        removeEventListener: () => {
          throw new Error("host cleanup failed");
        },
      } as unknown as AbortSignal;
      const first = computeLayoutInWorker(model, "force", undefined, signal);
      const second = computeOverlapsInWorker(model);
      workers[0]!.onerror!();
      expect(
        (await bounded(first, "cleanup fault completion", 5_000)) === null &&
          (await bounded(
            second,
            "concurrent cleanup fault completion",
            5_000,
          )) === null &&
          workers[0]!.terminated &&
          pagehideListeners.size === 0,
        "one failing cleanup still completes every request during Worker shutdown",
      );
      return;
    }
    if (scenario === "constructor" || scenario === "send-error") {
      expect(
        (await computeLayoutInWorker(model, "force")) === null,
        "construction and send failure resolve to fallback",
      );
      expect(
        (await computeLayoutInWorker(model, "force")) === null,
        "a failed transport remains unavailable",
      );
      expect(
        workers.length === (scenario === "constructor" ? 0 : 1),
        "unavailable transport is not repeatedly created",
      );
      return;
    }
    if (scenario === "timeout") {
      const originalSetTimeout = globalThis.setTimeout;
      let timeout: (() => void) | undefined;
      globalThis.setTimeout = ((handler: () => void) => {
        timeout = handler;
        return 1;
      }) as unknown as typeof setTimeout;
      try {
        const promise = computeLayoutInWorker(model, "force");
        const other = computeOverlapsInWorker(model);
        timeout!();
        expect(
          (await promise) === null &&
            (await other) === null &&
            workers[0]!.terminated,
          "timed-out work terminates and resolves every pending request",
        );
        expect(
          (await computeLayoutInWorker(model, "force")) === null,
          "timed-out transport selects fallback for later calls",
        );
      } finally {
        globalThis.setTimeout = originalSetTimeout;
      }
      clock.now = 1000;
      const retried = computeOverlapsInWorker(model);
      const replacement = workers.at(-1)!;
      const request = replacement.messages.at(-1)! as Extract<
        ComputeRequest,
        { id: number }
      >;
      replacement.emit({ id: request.id, result: resolveNodeOverlaps(model) });
      expect(
        (await retried) !== null && workers.length === 2,
        "a timed-out Worker can recover after its cooldown",
      );
      events.dispatchEvent(new Event("pagehide"));
      return;
    }
    if (
      scenario === "transient-response" ||
      scenario === "transient-send" ||
      scenario === "retry-limit"
    ) {
      const failures = scenario === "retry-limit" ? 3 : 1;
      for (let attempt = 0; attempt < failures; attempt++) {
        const failed = computeLayoutInWorker(model, "force");
        const active = workers.at(-1)!;
        if (scenario !== "transient-send") {
          const request = active.messages.at(-1)! as Extract<
            ComputeRequest,
            { id: number }
          >;
          active.emit({
            id: request.id,
            error: "temporary download failure",
            failure: "transient",
          });
        }
        expect(
          // eslint-disable-next-line no-await-in-loop
          (await failed) === null && active.terminated,
          "transient failures resolve pending work and stop the failed Worker",
        );
        expect(
          // eslint-disable-next-line no-await-in-loop
          (await computeOverlapsInWorker(model)) === null &&
            workers.length === attempt + 1 &&
            pagehideListeners.size === 0,
          "cooldown avoids repeated construction and releases pagehide listeners",
        );
        clock.now += (attempt + 1) * 1000;
      }
      if (scenario === "retry-limit") {
        clock.now += 100_000;
        expect(
          (await computeLayoutInWorker(model, "force")) === null &&
            workers.length === 3,
          "three consecutive failures stop retries for this page",
        );
        return;
      }
      const retried = computeOverlapsInWorker(model);
      const replacement = workers.at(-1)!;
      const request = replacement.messages.at(-1)! as Extract<
        ComputeRequest,
        { id: number }
      >;
      replacement.emit({ id: request.id, result: resolveNodeOverlaps(model) });
      expect(
        (await retried) !== null && workers.length === 2,
        "a later request restores a successful Worker after the cooldown",
      );

      const fault = computeOverlapsInWorker(model);
      replacement.onerror!();
      expect(
        (await fault) === null,
        "a later transport fault also settles work",
      );
      clock.now += 1000;
      const recovered = computeOverlapsInWorker(model);
      const third = workers.at(-1)!;
      const thirdRequest = third.messages.at(-1)! as Extract<
        ComputeRequest,
        { id: number }
      >;
      third.emit({ id: thirdRequest.id, result: resolveNodeOverlaps(model) });
      expect(
        (await recovered) !== null && workers.length === 3,
        "successful recovery resets the cooldown and consecutive-failure count",
      );
      events.dispatchEvent(new Event("pagehide"));
      return;
    }
    if (scenario === "abort-error") {
      let cancel: (() => void) | undefined;
      let removed = false;
      const signal = {
        aborted: false,
        addEventListener: (_type: string, listener: () => void) => {
          cancel = listener;
        },
        removeEventListener: () => {
          removed = true;
        },
      } as unknown as AbortSignal;
      const promise = computeLayoutInWorker(model, "force", undefined, signal);
      workers[0]!.throwOnCancel = true;
      try {
        cancel!();
      } catch {
        expect(false, "abort transport errors must not escape cancellation");
      }
      const result = await Promise.race([
        promise,
        new Promise<string>((resolve) =>
          setTimeout(() => resolve("unresolved"), 25),
        ),
      ]);
      expect(
        result === null && removed,
        "transport failure during abort still resolves and removes the listener",
      );
      return;
    }

    throw new Error(`Unhandled recovery scenario: ${scenario}`);
  },
);

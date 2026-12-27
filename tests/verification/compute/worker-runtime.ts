import {
  runInSlices,
  runTask,
  runTaskSlice,
  SLICE_MS,
} from "@/features/graph-editor/compute/run-in-slices";
import { RUST_KERNEL_URL } from "@/features/graph-editor/compute/kernel-asset";
import { computeLayoutInWorker } from "@/features/graph-editor/compute/worker-client";
import type {
  ComputeJob,
  ComputeRequest,
  ComputeResponse,
} from "@/features/graph-editor/compute/worker-protocol";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type { GraphModel } from "@/features/graph-editor/core/graph/model";
import { createEdgeRoutingTask } from "@/features/graph-editor/core/layout/edge-routing";
import { restoreRoutingDelta } from "@/features/graph-editor/compute/routing-result";
import { interactiveRerouteEdgeIdsTask } from "@/features/graph-editor/core/layout/interactive-routing";
import { createManualLayoutCommand } from "@/features/graph-editor/layouts/manual-layouts";
import { resolveNodeOverlaps } from "@/features/graph-editor/layouts/resolve-node-overlaps";
import { createVerification } from "@/tests/verification/assertions";
import { bounded } from "@/tests/fixtures/real-compute-workers";
import { model } from "@/tests/fixtures/worker-model";

/* eslint-disable unicorn/require-post-message-target-origin -- Web Worker messages do not accept targetOrigin. */
const { expect, finish } = createVerification("Wasm worker runtime");

{
  let steps = 0;
  function* example() {
    steps++;
    yield;
    steps++;
    return "finished";
  }
  const task = example();
  const first = runTaskSlice(task, performance.now() - SLICE_MS - 1);
  expect(
    !first.done && steps === 1,
    "an expired time slice advances exactly one step",
  );
  expect(
    runTask(task) === "finished" && steps === 2,
    "synchronous execution resumes the same generator",
  );
  const controller = new AbortController();
  controller.abort();
  expect(
    (await runInSlices(example(), controller.signal)) === null && steps === 2,
    "a cancelled task never starts its next slice",
  );
}
expect(
  (await computeLayoutInWorker(model, "force")) === null,
  "server rendering uses the fallback without a browser Worker",
);
await verifyRealWorker(false);
await verifyRealWorker(true);
await verifyRealWorker("abi");
async function verifyRealWorker(failFirst: boolean | "abi") {
  const moduleUrl = new URL(
    "../../../features/graph-editor/compute/graph-compute.worker.ts",
    import.meta.url,
  ).href;
  const bytesUrl = new URL(`../../../public${RUST_KERNEL_URL}`, import.meta.url)
    .href;
  const source = `
    import { readFile } from "node:fs/promises";
    let calls = 0;
    globalThis.fetch = async (url) => {
      if (url !== ${JSON.stringify(RUST_KERNEL_URL)}) throw new Error("Unexpected kernel URL");
      calls++;
      await new Promise(resolve => setTimeout(resolve, 30));
      if (${failFirst === true} && calls === 1) return new Response(null, {status: 404});
      if (${failFirst === "abi"}) return new Response(new Uint8Array([0,97,115,109,1,0,0,0]));
      return new Response(await readFile(new URL(${JSON.stringify(bytesUrl)})));
    };
    await import(${JSON.stringify(moduleUrl)});
    postMessage({ready: true});
  `;
  const worker = new Worker(
    `data:application/javascript,${encodeURIComponent(source)}`,
  );
  const responses = new Map<number, ComputeResponse>();
  const waiters = new Map<number, (value: ComputeResponse) => void>();
  let ready: (() => void) | undefined;
  const readyPromise = new Promise<void>((resolve) => {
    ready = resolve;
  });
  worker.onmessage = (
    event: MessageEvent<ComputeResponse | { ready: true }>,
  ) => {
    if ("ready" in event.data) {
      ready!();
      return;
    }
    const response = event.data;
    responses.set(response.id, response);
    waiters.get(response.id)?.(response);
  };
  try {
    await bounded(readyPromise, "real worker starts", 5_000);
    if (!failFirst) {
      const invalidJobs: [number, ComputeJob][] = [
        [
          100,
          {
            kind: "overlap",
            model: { ...model, nodes: [{ ...model.nodes[0], x: 1e308 }] },
          },
        ],
        [
          101,
          {
            kind: "routing",
            model,
            options: {},
            interaction: {
              previousNodes: [{ ...model.nodes[0], y: 1_000_000_001 }],
              movedNodeIds: new Set(["a"]),
            },
          },
        ],
      ];
      for (const [id, job] of invalidJobs) {
        worker.postMessage({ id, job } satisfies ComputeRequest);
        // eslint-disable-next-line no-await-in-loop -- Reject each input before the first valid initialization.
        const invalid = await responseFor(id);
        expect(
          "error" in invalid &&
            invalid.failure === "input" &&
            invalid.error.includes("Unsupported graph coordinates"),
          "the real Worker rejects unsupported graph and interaction coordinates before Wasm initialization",
        );
      }
    }
    if (failFirst === "abi") {
      worker.postMessage({
        id: 1,
        job: { kind: "layout", model, layout: "force" },
      } satisfies ComputeRequest);
      const incompatible = await responseFor(1);
      expect(
        "error" in incompatible && incompatible.failure === "permanent",
        "the real Worker classifies incompatible modules as permanent failures",
      );
      return;
    }
    if (failFirst) {
      worker.postMessage({
        id: 1,
        job: { kind: "layout", model, layout: "force" },
      } satisfies ComputeRequest);
      const failed = await responseFor(1);
      expect(
        "error" in failed &&
          failed.failure === "transient" &&
          failed.error.includes("download failed"),
        "real Worker reports Wasm initialization failure",
      );
    } else {
      worker.postMessage({
        id: 1,
        job: { kind: "layout", model, layout: "force" },
      } satisfies ComputeRequest);
      worker.postMessage({ cancel: 1 } satisfies ComputeRequest);
    }
    worker.postMessage({
      id: 2,
      job: { kind: "layout", model, layout: "force", rootNodeId: "b" },
    } satisfies ComputeRequest);
    const layout = await responseFor(2);
    expect(
      "result" in layout &&
        (layout.kernels.force_layout ?? 0) > 0 &&
        !layout.kernels.resolve_overlaps &&
        JSON.stringify(layout.result) ===
          JSON.stringify(createManualLayoutCommand(model, "force", "b")),
      "real Worker produces the same force intent as the reference",
    );
    if (!failFirst)
      expect(
        !responses.has(1),
        "cancellation while Wasm initializes suppresses the cancelled result",
      );
    worker.postMessage({
      id: 3,
      job: { kind: "overlap", model },
    } satisfies ComputeRequest);
    const overlaps = await responseFor(3);
    expect(
      "result" in overlaps &&
        (overlaps.kernels.resolve_overlaps ?? 0) > 0 &&
        !overlaps.kernels.force_layout &&
        JSON.stringify(overlaps.result) ===
          JSON.stringify(resolveNodeOverlaps(model)),
      "real Worker keeps measured capsule geometry and overlap metadata",
    );
    const routingOptions = {
      mode: "quality" as const,
      previousMeta: new Map(),
      rerouteEdgeIds: new Set(["ab", "bc"]),
    };
    worker.postMessage({
      id: 4,
      job: { kind: "routing", model, options: routingOptions },
    } satisfies ComputeRequest);
    const routing = await responseFor(4);
    const task = createEdgeRoutingTask(model, routingOptions);
    let step = task.next();
    while (!step.done) step = task.next();
    expect(
      "result" in routing &&
        routing.result instanceof Map &&
        JSON.stringify([...routing.result]) === JSON.stringify([...step.value]),
      "real Worker round trips routing Maps and Sets through structured clone",
    );
    const dragGraph: GraphModel = {
      ...createEmptyGraphModel(),
      nodes: [
        { id: "a", label: "A", order: 0, x: -200, y: 0 },
        { id: "b", label: "B", order: 1, x: 200, y: 0 },
        { id: "c", label: "C", order: 2, x: 0, y: 400 },
        { id: "d", label: "D", order: 3, x: -200, y: 800 },
        { id: "e", label: "E", order: 4, x: 200, y: 800 },
        { id: "f", label: "F", order: 5, x: -200, y: 1600 },
        { id: "g", label: "G", order: 6, x: 200, y: 1600 },
      ],
      edges: [
        { id: "ab", source: "a", target: "b" },
        { id: "de", source: "d", target: "e" },
        { id: "fg", source: "f", target: "g" },
      ],
    };
    const baseline = runTask(
      createEdgeRoutingTask(dragGraph, { mode: "simple" }),
    );
    const interaction = {
      previousNodes: [{ ...dragGraph.nodes[2]!, y: 0 }],
      movedNodeIds: new Set(["c"]),
    };
    const reroute = runTask(
      interactiveRerouteEdgeIdsTask(
        {
          ...dragGraph,
          nodes: [...dragGraph.nodes, ...interaction.previousNodes],
        },
        baseline,
        interaction.movedNodeIds,
      ),
    );
    const currentOnly = runTask(
      interactiveRerouteEdgeIdsTask(
        dragGraph,
        baseline,
        interaction.movedNodeIds,
      ),
    );
    expect(
      reroute?.has("ab") === true &&
        !reroute.has("de") &&
        currentOnly?.size === 0,
      "drag rerouting checks the obstacle's original and current positions",
    );
    worker.postMessage({
      id: 5,
      job: {
        kind: "routing",
        model: dragGraph,
        options: { mode: "quality", previousMeta: baseline },
        interaction,
      },
    } satisfies ComputeRequest);
    const dragged = await responseFor(5);
    const expectedDrag = runTask(
      createEdgeRoutingTask(dragGraph, {
        mode: "quality",
        previousMeta: baseline,
        rerouteEdgeIds: reroute,
      }),
    );
    expect(
      "routingDelta" in dragged &&
        dragged.routingDelta.get("de") === null &&
        dragged.routingDelta.get("fg") === null,
      "real interactive Worker sends a delta when multiple remote routes are retained",
    );
    if ("routingDelta" in dragged) {
      const restored = restoreRoutingDelta(dragged.routingDelta, baseline);
      expect(
        JSON.stringify([...restored]) === JSON.stringify([...expectedDrag]),
        "real Worker delta restores the same reroute result and order as the complete task",
      );
    }
    worker.postMessage({
      id: 6,
      job: { kind: "routing", model, options: { mode: "simple" } },
    } satisfies ComputeRequest);
    const simple = await responseFor(6);
    expect(
      "result" in simple && Object.keys(simple.kernels).length === 0,
      "a real JS-only Worker route does not claim Rust kernel execution",
    );
    const measuredDrag = {
      ...dragGraph,
      nodes: dragGraph.nodes.map((node) =>
        node.id === "c"
          ? { ...node, x: 1000, y: 0, measuredWidth: 2400 }
          : node,
      ),
    };
    const previousNodes = [{ ...dragGraph.nodes[2]!, x: 1000 }];
    worker.postMessage({
      id: 7,
      job: {
        kind: "routing",
        model: measuredDrag,
        options: { mode: "quality", previousMeta: baseline },
        interaction: {
          previousNodes,
          movedNodeIds: new Set(["c"]),
        },
      },
    } satisfies ComputeRequest);
    const retainedMeasured = await responseFor(7);
    expect(
      "routingDelta" in retainedMeasured &&
        retainedMeasured.routingDelta.get("ab") !== null &&
        retainedMeasured.routingDelta.get("de") === null &&
        retainedMeasured.routingDelta.get("fg") === null,
      "compact Worker selection uses measured current capsule geometry while retaining remote routes",
    );
  } finally {
    worker.terminate();
  }

  function responseFor(id: number): Promise<ComputeResponse> {
    const existing = responses.get(id);
    if (existing) return Promise.resolve(existing);
    return bounded(
      new Promise<ComputeResponse>((resolve) => {
        waiters.set(id, resolve);
      }),
      `real worker response ${id}`,
      5_000,
    );
  }
}

finish();

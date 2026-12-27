import { withRustKernelSuppressed } from "@/features/graph-editor/compute/rust-kernel";
import { projectRustEdgeObstacles } from "@/features/graph-editor/compute/wasm-routing";
import type { GraphNode } from "@/features/graph-editor/core/graph/model";
import { nodeGeometryWidth } from "@/features/graph-editor/core/graph/node-size";
import { projectedEdgeObstacles } from "@/features/graph-editor/core/layout/edge-routing-curves";

import { loadTestKernel } from "../../fixtures/wasm-kernel";
import { seededRandom } from "@/tests/fixtures/random";
import { runAlternatingPair } from "../measurements";
import { median } from "../statistics";

await loadTestKernel();
const edge = { id: "edge", source: "source", target: "target" };
const random = seededRandom(13732);
for (const wide of [false, true]) {
  for (const count of [32, 64, 100, 300, 1000]) {
    const source: GraphNode = { id: "source", order: 0, label: "", x: 0, y: 0 };
    const target: GraphNode = {
      id: "target",
      order: 1,
      label: "",
      x: 2100,
      y: 430,
    };
    const nodes = [
      source,
      target,
      ...Array.from({ length: count - 2 }, (_, index) => ({
        id: `n${index}`,
        order: index + 2,
        label: wide && index % 2 === 0 ? "長い頂点ラベル".repeat(4) : "",
        x: random() * 2800 - 300,
        y: random() * 600 - 150,
      })),
    ].map((node) => ({ ...node, measuredWidth: nodeGeometryWidth(node) }));
    const run = () => projectedEdgeObstacles(edge, source, target, nodes, 30);
    const dispatchesOnMeasuredChord =
      projectRustEdgeObstacles(edge, source, target, nodes, 30) !== null;
    const { javascriptMedianMs, wasmMedianMs } = measurePair(
      () => withRustKernelSuppressed(run),
      run,
    );
    let rustResults = 0;
    const sampleChords = Array.from({ length: 40 }, (_, index) => ({
      ...target,
      x: 1700 + index * 19,
      y: 83 + index * 11,
    }));
    for (const chord of sampleChords)
      if (projectRustEdgeObstacles(edge, source, chord, nodes, 30) !== null)
        rustResults++;
    console.log(
      JSON.stringify({
        name: `projected ${count} measured ${wide ? "mixed long labels" : "circles"}`,
        javascriptMedianMs,
        wasmMedianMs,
        speedup: dispatchesOnMeasuredChord
          ? javascriptMedianMs / wasmMedianMs
          : null,
        sameOutput: true,
        rustResults,
        sampleChords: sampleChords.length,
        dispatchesOnMeasuredChord,
        passes: 12,
        warmPasses: 5,
        callsPerPass: 50,
        measurement: dispatchesOnMeasuredChord ? "Rust versus JS" : "both JS",
      }),
    );
  }
}

function measurePair(javascript: () => unknown, wasm: () => unknown) {
  const javascriptTimes: number[] = [];
  const wasmTimes: number[] = [];
  let referenceSignature: string | undefined;
  for (let pass = 0; pass < 12; pass++) {
    const measure = (run: () => unknown, times: number[]) => {
      let result: unknown;
      const start = performance.now();
      for (let repeat = 0; repeat < 50; repeat++) result = run();
      const elapsed = (performance.now() - start) / 50;
      if (pass >= 5) times.push(elapsed);
      return JSON.stringify(result);
    };
    const [before, after] = runAlternatingPair(
      pass,
      () => measure(javascript, javascriptTimes),
      () => measure(wasm, wasmTimes),
    );
    if (
      before !== after ||
      (referenceSignature !== undefined && before !== referenceSignature)
    ) {
      throw new Error(`projection output signatures differ on pass ${pass}`);
    }
    referenceSignature = before;
  }
  return {
    javascriptMedianMs: median(javascriptTimes),
    wasmMedianMs: median(wasmTimes),
  };
}

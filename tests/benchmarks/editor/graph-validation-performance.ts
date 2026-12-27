import { createMeasurements } from "../measurements";
import { reportMetrics } from "../report";
import { lineCycleGraph } from "../../fixtures/cycle-graphs";
import {
  parseGraphModelJson,
  serializeGraphModel,
} from "@/features/graph-editor/core/graph/graph-json";
import { updateNodeCommand } from "@/features/graph-editor/core/graph/graph-intents";
import { isGraphText } from "@/features/graph-editor/core/graph/graph-limits";
import { prepareGraphTransaction } from "@/features/graph-editor/core/graph/graph-transaction";

const iterations = 15;
const { measure, metrics } = createMeasurements(iterations, 5);

for (const [name, text, count] of [
  ["short labels", "123", 10_000],
  ["256 BMP code points", "長".repeat(256), 10_000],
  ["256 astral code points", "🧭".repeat(256), 10_000],
  ["oversized label", "長".repeat(1_000_000), 1],
] as const) {
  measure(name, () => {
    let accepted = 0;
    for (let i = 0; i < count; i += 1) accepted += Number(isGraphText(text));
    return accepted;
  });
}

for (const [name, label] of [
  ["limits short labels", "node"],
  ["limits long labels", "長".repeat(256)],
] as const) {
  const graph = lineCycleGraph(1000, 5000, { spacing: 80, label });
  const raw = serializeGraphModel(graph);
  measure(`${name} import`, () => parseGraphModelJson(raw));
  measure(`${name} transaction`, () =>
    prepareGraphTransaction(graph, updateNodeCommand("n0", { x: 17 }), 0),
  );
}

reportMetrics({ iterations, metrics });

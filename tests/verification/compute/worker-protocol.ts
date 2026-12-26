import {
  createRoutingDelta,
  restoreRoutingDelta,
} from "@/features/graph-editor/compute/routing-result";
import { restoreRoutingInteractionNodes } from "@/features/graph-editor/compute/routing-interaction";
import { createVerification } from "@/tests/verification/assertions";
import { routeMeta } from "@/tests/fixtures/route-examples";
import { model } from "@/tests/fixtures/worker-model";

const { expect, finish } = createVerification("Worker routing protocol");

verifyRoutingDelta();
verifyRoutingInteraction();
function verifyRoutingInteraction() {
  const current = [
    { id: "a", label: "first", order: 0, x: 0, y: 0, color: "blue" as const },
    { id: "b", label: "B", order: 1, x: 100, y: 0 },
    { id: "a", label: "duplicate", order: 2, x: 200, y: 0 },
  ];
  const previous = [
    { ...current[0]!, x: -100 },
    { ...current[2]!, x: -200 },
  ];
  const measuredModel = {
    ...model,
    nodes: current.map((node) => ({
      ...node,
      measuredWidth: 999,
      measuredHeight: 72,
    })),
  };
  const compact = restoreRoutingInteractionNodes(measuredModel, {
    previousNodes: previous,
    movedNodeIds: new Set(["a"]),
  });
  expect(
    JSON.stringify(compact) ===
      JSON.stringify([...measuredModel.nodes, ...previous]) &&
      new Map(compact.map((node) => [node.id, node])).get("a") ===
        previous[1] &&
      compact
        .slice(0, current.length)
        .every(
          (node) => "measuredHeight" in node && node.measuredHeight === 72,
        ),
    "compact interactions retain obstacle order, both positions, colors, measured geometry and duplicate-id last-wins lookup",
  );
  expect(
    measuredModel.nodes.every((node) => node.measuredWidth === 999) &&
      compact !== current,
    "interaction restoration preserves the measured route model",
  );
}

function verifyRoutingDelta() {
  const previous = new Map([
    ["removed", routeMeta(10)],
    ["ab", routeMeta(20)],
    ["bc", routeMeta(30)],
    ["de", routeMeta(40)],
  ]);
  const result = new Map([
    ["de", previous.get("de")!],
    ["added", routeMeta(50)],
    ["bc", previous.get("bc")!],
    ["ab", previous.get("ab")!],
  ]);
  const delta = createRoutingDelta(result, previous);
  expect(
    delta instanceof Map &&
      delta.get("de") === null &&
      delta.get("bc") === null &&
      delta.get("ab") === null &&
      delta.get("added")?.bowPx === 50,
    "responses use null markers when more than half of the routes are retained",
  );
  if (delta) {
    const restored = restoreRoutingDelta(structuredClone(delta), previous);
    expect(
      JSON.stringify([...restored]) === JSON.stringify([...result]) &&
        !restored.has("removed") &&
        restored.get("ab") === previous.get("ab"),
      "structured-cloned deltas preserve result order, additions, deletions and retained identity",
    );
  }
  const allRetained = createRoutingDelta(previous, previous);
  expect(
    allRetained instanceof Map &&
      [...allRetained.values()].every((value) => value === null),
    "an entirely retained result still carries its complete key order",
  );
  expect(
    createRoutingDelta(
      new Map([
        ["ab", previous.get("ab")!],
        ["bc", routeMeta(99)],
      ]),
      previous,
    ) === null &&
      createRoutingDelta(structuredClone(previous), previous) === null &&
      createRoutingDelta(new Map(), previous) === null,
    "half-retained, all-replaced and empty results keep the full response contract",
  );
  let rejected = false;
  try {
    restoreRoutingDelta(new Map([["missing", null]]), previous);
  } catch {
    rejected = true;
  }
  expect(
    rejected,
    "a null marker without its baseline must reject restoration",
  );
}

finish();

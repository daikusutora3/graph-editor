import cytoscape, { type Core } from "cytoscape";
import { createGraphImageExporter } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-image-export";
import type { SelectionState } from "@/features/graph-editor/core/view/types";
import { stubProperties } from "../../fixtures/stub-properties";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Image export ownership");
const frames: FrameRequestCallback[] = [];
const restoreGlobals = stubProperties(globalThis, {
  document: { fonts: { ready: Promise.resolve() } },
  requestAnimationFrame: (callback: FrameRequestCallback) =>
    frames.push(callback),
});
const detail = {
  scope: "full",
  background: "white",
  includeSelection: false,
} as const;

function fixture() {
  const cy = cytoscape({
    headless: true,
    elements: [{ data: { id: "a" } }, { data: { id: "b" } }],
  });
  cy.getElementById("a").select().addClass("edge-source");
  const cyRef: { current: Core | null } = { current: cy };
  const selectionRef: { current: SelectionState } = {
    current: { nodeIds: ["a"], edgeIds: [] },
  };
  const suppressSelectionSyncRef = { current: false };
  const edgeSourceNodeIdRef: { current: string | null } = { current: "a" };
  const renders: { selected: string[]; source: string[] }[] = [];
  const completions: PromiseWithResolvers<Blob>[] = [];
  cy.png = (() => {
    renders.push({
      selected: cy.elements(":selected").map((el) => el.id()),
      source: cy.nodes(".edge-source").map((el) => el.id()),
    });
    const pending = Promise.withResolvers<Blob>();
    completions.push(pending);
    return pending.promise;
  }) as Core["png"];
  const exportPng = createGraphImageExporter({
    cyRef,
    selectionRef,
    suppressSelectionSyncRef,
    edgeSourceNodeIdRef,
  });
  return {
    cy,
    cyRef,
    selectionRef,
    suppressSelectionSyncRef,
    edgeSourceNodeIdRef,
    renders,
    exportPng,
    finishPng(result: string | Error) {
      const pending = completions.shift();
      if (!pending) throw new Error("No pending PNG encoding");
      if (result instanceof Error) pending.reject(result);
      else pending.resolve(new Blob([result]));
    },
    // Attach the rejection handler before triggering destruction or cancellation.
    exportExpectingFailure(signal?: AbortSignal) {
      return exportPng(signal ? { ...detail, signal } : detail).then(
        () => false,
        (error: unknown) =>
          !signal || (signal.aborted && error === signal.reason),
      );
    },
    [Symbol.dispose]() {
      if (!cy.destroyed()) cy.destroy();
    },
  };
}

function delayFonts() {
  const { promise, resolve } = Promise.withResolvers<void>();
  const restore = stubProperties(document.fonts, { ready: promise });
  return {
    finish: resolve,
    restore,
    [Symbol.dispose]() {
      resolve();
      restore();
    },
  };
}

async function microtasks() {
  // eslint-disable-next-line no-await-in-loop
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
async function paint() {
  await microtasks();
  const frame = frames.shift();
  if (!frame) throw new Error("Export did not request a frame");
  frame(0);
  await microtasks();
}

{
  using f = fixture();
  const first = f.exportPng(detail);
  await paint();
  const second = f.exportPng(detail);
  const third = f.exportPng({ ...detail, includeSelection: true });
  await microtasks();
  expect(
    f.renders.length === 1 && frames.length === 0,
    "only one renderer mutation/encoding is in flight",
  );
  expect(
    f.suppressSelectionSyncRef.current,
    "selection stays suppressed until encoding completes",
  );
  f.finishPng("preview");
  await first;
  await paint();
  expect(
    f.suppressSelectionSyncRef.current &&
      f.renders[1]!.selected.length === 0 &&
      f.renders[1]!.source.length === 0,
    "the second export excludes selection and draft-source paint after the first restores them",
  );
  f.finishPng("copy");
  await second;
  await paint();
  expect(
    f.renders[2]!.selected.join() === "a",
    "a queued include-selection request retains its own settings",
  );
  f.finishPng("save");
  expect(
    (await (await third).text()) === "save",
    "each request receives its own encoded blob",
  );
  expect(
    !f.suppressSelectionSyncRef.current && f.cy.getElementById("a").selected(),
    "the final export restores selection and releases suppression",
  );
}
{
  using f = fixture();
  const first = f.exportExpectingFailure();
  await paint();
  const second = f.exportPng(detail);
  f.finishPng(new Error("injected PNG failure"));
  expect(await first, "PNG failures reject the original request");
  await paint();
  expect(
    f.renders[1]!.selected.length === 0,
    "a failed request does not poison the export queue",
  );
  f.selectionRef.current = { nodeIds: ["b"], edgeIds: [] };
  f.edgeSourceNodeIdRef.current = null;
  f.finishPng("next");
  await second;
  expect(
    f.cy.getElementById("b").selected() &&
      !f.cy.getElementById("a").selected() &&
      f.cy.nodes(".edge-source").length === 0,
    "restoration preserves selection changes and canceled draft sources during encoding",
  );
  expect(
    !f.suppressSelectionSyncRef.current,
    "failure and recovery leave no suppression owner behind",
  );
}
{
  using f = fixture();
  const first = f.exportPng(detail);
  await paint();
  const queued = f.exportExpectingFailure();
  f.cy.destroy();
  f.cyRef.current = null;
  f.finishPng("old");
  await first;
  expect(await queued, "queued work rejects after its canvas is destroyed");
  expect(
    f.renders.length === 1 && !f.suppressSelectionSyncRef.current,
    "unmount does not render a replacement canvas or retain suppression",
  );
}

await verifyPrePaintChanges(false);
await verifyPrePaintChanges(true);

await verifyLabelBackground("white", "rgb(255,255,255)");
await verifyLabelBackground("black", "rgb(0,0,0)");
await verifyLabelBackground("transparent", "rgb(249,250,251)");

{
  using f = fixture();
  const replacement = cytoscape({
    headless: true,
    elements: [{ data: { id: "a" } }, { data: { id: "b" } }],
  });
  replacement.getElementById("b").select().addClass("edge-source");
  let replacementRenders = 0;
  replacement.png = (() => {
    replacementRenders++;
    return Promise.resolve(new Blob(["replacement"]));
  }) as Core["png"];
  try {
    const pending = f.exportExpectingFailure();
    await microtasks();
    expect(
      frames.length === 1 && f.suppressSelectionSyncRef.current,
      "the active export owns suppression while waiting for its frame",
    );
    f.cyRef.current = replacement;
    await paint();
    expect(
      (await pending) &&
        f.renders.length === 0 &&
        replacementRenders === 0 &&
        !f.suppressSelectionSyncRef.current,
      "a replaced Core rejects active work before PNG rendering and releases suppression",
    );
    expect(
      replacement.getElementById("b").selected() &&
        replacement
          .nodes(".edge-source")
          .map((node) => node.id())
          .join() === "b",
      "an old request does not restore selection or draft paint onto the replacement Core",
    );
  } finally {
    replacement.destroy();
  }
}

{
  using f = fixture();
  const originalStartBatch = f.cy.startBatch.bind(f.cy);
  try {
    const pending = f.exportExpectingFailure();
    await paint();
    let failRestoration = true;
    f.cy.startBatch = (() => {
      if (failRestoration) {
        failRestoration = false;
        throw new Error("injected restoration failure");
      }
      return originalStartBatch();
    }) as Core["startBatch"];
    f.finishPng("encoded");
    expect(
      (await pending) && !f.suppressSelectionSyncRef.current,
      "a restoration exception still releases suppression in the outer finally",
    );
    f.selectionRef.current = { nodeIds: ["b"], edgeIds: [] };
    const recovered = f.exportPng({ ...detail, includeSelection: true });
    await paint();
    expect(
      f.renders[1]!.selected.join() === "b",
      "a restoration exception does not poison later exports or their current selection",
    );
    f.finishPng("recovered");
    await recovered;
    expect(
      !f.suppressSelectionSyncRef.current,
      "recovery after a restoration exception leaves suppression released",
    );
  } finally {
    f.cy.startBatch = originalStartBatch;
  }
}

{
  using f = fixture();
  const first = f.exportPng(detail);
  await paint();
  const oldPreview = new AbortController();
  const canceled = f.exportExpectingFailure(oldPreview.signal);
  const action = f.exportPng({ ...detail, includeSelection: true });
  oldPreview.abort();
  expect(
    await canceled,
    "a queued canceled preview settles before encoding completes",
  );
  f.finishPng("first");
  await first;
  await paint();
  expect(
    f.renders.length === 2 && f.renders[1]!.selected.join() === "a",
    "superseded preview work is skipped and an explicit action retains its policy",
  );
  f.finishPng("action");
  await action;
}

{
  using f = fixture();
  const controller = new AbortController();
  const preview = f.exportExpectingFailure(controller.signal);
  await paint();
  const action = f.exportPng(detail);
  controller.abort();
  expect(
    await preview,
    "the preview caller stops waiting for an obsolete active PNG",
  );
  await microtasks();
  expect(
    f.renders.length === 1 && f.suppressSelectionSyncRef.current,
    "active encoding keeps exclusive selection ownership until it settles",
  );
  f.selectionRef.current = { nodeIds: ["b"], edgeIds: [] };
  f.finishPng("obsolete");
  await paint();
  f.finishPng("action");
  await action;
  expect(
    f.renders.length === 2 &&
      f.cy.getElementById("b").selected() &&
      !f.suppressSelectionSyncRef.current,
    "the next action proceeds after cancellation and restores current selection",
  );
}

{
  using f = fixture();
  using fonts = delayFonts();
  const controller = new AbortController();
  const preview = f.exportExpectingFailure(controller.signal);
  await microtasks();
  controller.abort();
  expect(
    await preview,
    "cancellation settles a preview while fonts are unresolved",
  );
  await microtasks();
  expect(
    !f.suppressSelectionSyncRef.current && f.renders.length === 0,
    "pre-encoding cancellation restores selection and releases the renderer",
  );
  fonts.restore();
  const action = f.exportPng(detail);
  await paint();
  f.finishPng("action");
  await action;
}
restoreGlobals();
finish();

async function verifyLabelBackground(
  background: "white" | "black" | "transparent",
  painted: string,
) {
  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    elements: [
      { data: { id: "a" } },
      { data: { id: "b" } },
      { data: { id: "ab", source: "a", target: "b", label: "5" } },
    ],
    style: [
      {
        selector: "edge",
        style: { label: "data(label)", "text-background-color": "#f9fafb" },
      },
    ],
  });
  const labelBackground = () => {
    const color: unknown = cy
      .getElementById("ab")
      .style("text-background-color");
    return color;
  };
  let during: unknown;
  cy.png = (() => {
    during = labelBackground();
    return Promise.resolve(new Blob(["png"]));
  }) as Core["png"];
  const exportPng = createGraphImageExporter({
    cyRef: { current: cy },
    selectionRef: { current: { nodeIds: [], edgeIds: [] } },
    suppressSelectionSyncRef: { current: false },
  });
  try {
    const image = exportPng({ ...detail, background });
    await paint();
    await image;
    expect(
      during === painted,
      `labels cover their edge with the ${background} background of the image`,
    );
    expect(
      labelBackground() === "rgb(249,250,251)",
      "the canvas on screen keeps its label color",
    );
  } finally {
    cy.destroy();
  }
}

async function verifyPrePaintChanges(includeSelection: boolean) {
  using f = fixture();
  using fonts = delayFonts();
  const pending = f.exportPng({ ...detail, includeSelection });
  await microtasks();
  expect(
    f.renders.length === 0 &&
      frames.length === 0 &&
      f.suppressSelectionSyncRef.current,
    "fonts must finish before an export requests its paint frame",
  );
  f.selectionRef.current = { nodeIds: ["b"], edgeIds: [] };
  f.edgeSourceNodeIdRef.current = "b";
  f.cy.nodes(".edge-source").removeClass("edge-source");
  f.cy.getElementById("b").addClass("edge-source");

  f.cy.getElementById("a").select();
  fonts.finish();
  await microtasks();
  f.edgeSourceNodeIdRef.current = "a";
  f.cy.nodes(".edge-source").removeClass("edge-source");
  f.cy.getElementById("a").addClass("edge-source");
  await paint();
  expect(
    f.renders[0]!.selected.join() === (includeSelection ? "b" : "") &&
      f.renders[0]!.source.join() === (includeSelection ? "a" : ""),
    `${includeSelection ? "included" : "excluded"} selection and draft policy is reapplied immediately before PNG capture`,
  );
  f.finishPng("latest");
  await pending;
  expect(
    f.cy.getElementById("b").selected() &&
      !f.cy.getElementById("a").selected() &&
      f.cy
        .nodes(".edge-source")
        .map((node) => node.id())
        .join() === "a" &&
      !f.suppressSelectionSyncRef.current,
    "restoration uses the latest selection and draft after font/frame changes",
  );
}

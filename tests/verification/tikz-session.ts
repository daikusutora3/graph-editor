import { createStore } from "jotai/vanilla";

import {
  addEdgeCommand,
  addNodeCommand,
  createMoveNodesCommand,
  updateEdgeCommand,
  updateNodeCommand,
} from "../../features/graph-editor/core/graph/graph-intents";
import type {
  GraphIntent,
  GraphModel,
} from "../../features/graph-editor/core/graph/model";
import { computeEdgeRouting } from "../../features/graph-editor/core/layout/edge-routing";
import type { EdgeRoutes } from "../../features/graph-editor/io/tikz/tikz-graph";
import {
  clearGraphAtom,
  replaceGraphModelAtom,
} from "../../features/graph-editor/shell/state/editor-actions";
import {
  commitGraphAtom,
  graphAtom,
} from "../../features/graph-editor/shell/state/graph-atoms";
import {
  executeCommandAtom,
  futureAtom,
  historyAtom,
  redoAtom,
  undoAtom,
} from "../../features/graph-editor/shell/state/history-atoms";
import {
  applyTikzDraftAtom,
  openTikzTextAtom,
  syncTikzAtom,
  tikzHasTextAtom,
  tikzHasWaitingTextAtom,
  tikzSessionAtom,
  tikzTextAtom,
  toStoredTikz,
  typeTikzAtom,
  type TikzCanvas,
} from "../../features/graph-editor/shell/state/tikz-atoms";
import { createVerification } from "./harness";

const { expect, finish } = createVerification("TikZ session");

const route = (graph: GraphModel): EdgeRoutes =>
  computeEdgeRouting(graph, {
    mode: graph.settings.autoEdgeRouting ? "quality" : "simple",
  });

/** An editor with the text open, whose canvas answers at once. */
function openEditor(storage?: Map<string, string>, graph?: GraphModel) {
  const items = storage ?? new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => items.set(key, value),
        removeItem: (key: string) => items.delete(key),
      },
      addEventListener: () => {},
      dispatchEvent: () => true,
      setTimeout: () => 0,
      clearTimeout: () => {},
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { addEventListener: () => {} },
  });
  const store = createStore();
  if (graph) store.set(commitGraphAtom, graph);
  let adopted: { graph: GraphModel; routes: EdgeRoutes } | null = null;
  let isPressed = false;
  let release = () => {};
  const canvas: TikzCanvas = {
    routeGraph: (model) => Promise.resolve(route(model)),
    adoptRoutes: (model, routes) => {
      adopted = { graph: model, routes };
    },
    whenReleased: () =>
      isPressed
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Promise.resolve(),
  };
  const editor = {
    store,
    canvas,
    get graph() {
      return store.get(graphAtom);
    },
    get text() {
      return store.get(tikzTextAtom) ?? "";
    },
    get session() {
      return store.get(tikzSessionAtom);
    },
    press() {
      isPressed = true;
    },
    release() {
      isPressed = false;
      release();
    },
    /** What the canvas does once the graph has changed. */
    async sync() {
      const current = store.get(graphAtom);
      const routes =
        adopted && JSON.stringify(adopted.graph) === JSON.stringify(current)
          ? adopted.routes
          : route(current);
      await store.set(
        syncTikzAtom,
        { graph: current, routes },
        new AbortController().signal,
      );
    },
    async run(intent: GraphIntent) {
      store.set(executeCommandAtom, intent);
      await editor.sync();
    },
    type(change: (text: string) => string) {
      const base = editor.text;
      store.set(typeTikzAtom, change(base), base);
    },
    /** Goes back to the text of the graph, as the button for it does. */
    discard() {
      const { text } = editor.session!.document.picture;
      editor.type(() => text);
    },
    apply(signal = new AbortController().signal) {
      return store.set(applyTikzDraftAtom, canvas, signal);
    },
    /** Types, waits for the text to be applied, and lets the canvas redraw. */
    async edit(change: (text: string) => string) {
      editor.type(change);
      const result = await editor.apply();
      await editor.sync();
      return result;
    },
    async undo() {
      store.set(undoAtom);
      await editor.sync();
    },
    async redo() {
      store.set(redoAtom);
      await editor.sync();
    },
    node: (label: string) =>
      store.get(graphAtom).nodes.find((node) => node.label === label),
  };
  return editor;
}

const PICTURE = String.raw`\begin{tikzpicture}[every node/.style={circle,draw}]
  % the two ends
  \node (a) at (0,0) {A}; % start
  \node (b) at (2,0) {B};
  \draw (a) -- (b);
\end{tikzpicture}
`;

{
  const editor = openEditor();
  await editor.sync();
  expect(
    editor.text.includes("\\begin{tikzpicture}"),
    "an empty graph should offer an empty picture to type into",
  );
  const result = await editor.edit(() => PICTURE);
  expect(result?.isNew === true, "a first picture should count as new");
  expect(
    editor.graph.nodes.length === 2 && editor.graph.edges.length === 1,
    "typed text should become a graph",
  );
  expect(editor.text === PICTURE, "applied text should stay as it was typed");
  expect(
    editor.store.get(historyAtom).length === 1,
    "one typed picture should be one step of undo",
  );

  // Both directions in turn.
  const a = editor.node("A")!;
  await editor.run(
    createMoveNodesCommand("Move", { [a.id]: { x: a.x, y: a.y - 80 } }),
  );
  expect(
    editor.text === PICTURE.replace("(a) at (0,0)", "(a) at (0,1)"),
    `moving a vertex should change its coordinate alone:\n${editor.text}`,
  );
  await editor.edit((text) => text.replace("{B}", "{C}"));
  expect(
    editor.node("C")?.id !== undefined && editor.graph.nodes.length === 2,
    "a label typed into the text should reach the vertex",
  );
  expect(
    editor.graph.nodes[0]!.y === a.y - 80,
    "typing should not take back what was drawn",
  );

  // Undo and redo go through both kinds of change and restore the text.
  const last = editor.text;
  await editor.undo();
  expect(
    editor.text === PICTURE.replace("(a) at (0,0)", "(a) at (0,1)"),
    "undo should bring back the text before the typed change",
  );
  await editor.undo();
  expect(editor.text === PICTURE, "undo should bring back the typed text");
  await editor.redo();
  await editor.redo();
  expect(editor.text === last, "redo should bring back the later text");
}

{
  // A removed line comes back with its comment, not as a line of the editor.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  await editor.edit((text) =>
    text
      .replace("  \\node (a) at (0,0) {A}; % start\n", "")
      .replace("  \\draw (a) -- (b);\n", ""),
  );
  expect(editor.graph.nodes.length === 1, "a removed line should remove");
  await editor.undo();
  expect(
    editor.text === PICTURE && editor.graph.nodes.length === 2,
    "undo should restore a removed line exactly",
  );
}

{
  // Text that goes back to an earlier version is an undo, not a new change.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  const { graph } = editor;
  await editor.edit((text) => text.replace("  \\draw (a) -- (b);\n", ""));
  expect(editor.graph.edges.length === 0, "the edge should be gone");
  await editor.edit(() => PICTURE);
  expect(
    editor.store.get(historyAtom).length === 1 &&
      editor.store.get(futureAtom).length === 1,
    "typing the earlier text again should step back in the history",
  );
  expect(
    editor.graph.edges[0]?.id === graph.edges[0]!.id,
    "stepping back should bring back the same edge",
  );
  await editor.edit((text) => text.replace("  \\draw (a) -- (b);\n", ""));
  expect(
    editor.store.get(futureAtom).length === 0 &&
      editor.store.get(historyAtom).length === 2,
    "typing the later text again should step forward",
  );
}

{
  // Comments are no change of the graph, and undo does not lose them.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  const b = editor.node("B")!;
  await editor.run(
    createMoveNodesCommand("Move", { [b.id]: { x: b.x + 80, y: b.y } }),
  );
  const steps = editor.store.get(historyAtom).length;
  await editor.edit((text) => text.replace("% the two ends", "% both ends"));
  expect(
    editor.store.get(historyAtom).length === steps &&
      editor.session?.draft === null,
    "a changed comment should be accepted without a step of undo",
  );
  await editor.undo();
  expect(
    editor.text === PICTURE.replace("% the two ends", "% both ends"),
    `undoing a move should keep a comment typed after it:\n${editor.text}`,
  );
  await editor.redo();
  expect(
    editor.text ===
      PICTURE.replace("% the two ends", "% both ends").replace(
        "(b) at (2,0)",
        "(b) at (3,0)",
      ),
    `redoing it should keep the comment as well:\n${editor.text}`,
  );
}

{
  // Text that cannot be read leaves the graph alone and survives drawing.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  const { graph } = editor;
  await editor.edit((text) =>
    text.replace(
      "  \\draw (a) -- (b);\n",
      "  \\draw (a) -- (b);\n  \\node (c) at (1,\n",
    ),
  );
  expect(
    editor.graph === graph && Boolean(editor.session?.draft?.problems?.length),
    "half-typed text should not change the graph",
  );
  const a = editor.node("A")!;
  await editor.run(
    createMoveNodesCommand("Move", { [a.id]: { x: a.x - 80, y: a.y } }),
  );
  expect(
    editor.text.includes("(a) at (-1,0) {A}; % start") &&
      editor.text.includes("  \\node (c) at (1,\n"),
    `drawing should reach half-typed text without losing it:\n${editor.text}`,
  );
  expect(
    Boolean(editor.session?.draft?.problems?.length),
    "problems should be known again after the text moved",
  );
  await editor.edit((text) => text.replace("at (1,\n", "at (1,1) {C};\n"));
  expect(
    editor.graph.nodes.length === 3 && editor.session?.draft === null,
    "completed text should be applied",
  );
  expect(
    editor.node("A")!.x === a.x - 80,
    "completed text should keep what was drawn meanwhile",
  );

  editor.type((text) => text.replace("\\end{tikzpicture}", ""));
  await editor.apply();
  editor.discard();
  expect(
    editor.text.includes("(c) at (1,1) {C};") && editor.session?.draft === null,
    "typed text should be dropped on request",
  );
}

{
  // Shapes that the canvas would route differently are kept as they are typed.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() =>
    PICTURE.replace("(a) -- (b)", "(a) to[bend left=40] (b)"),
  );
  expect(
    Math.abs(editor.graph.edges[0]!.routing?.bowPx ?? 0) > 20,
    "a bend in the text should bend the edge",
  );
  expect(
    editor.text.includes("to[bend left=40]"),
    "the canvas should not rewrite a bend that it took over",
  );
  await editor.run(
    updateEdgeCommand(editor.graph.edges[0]!.id, { routing: undefined }),
  );
  expect(
    editor.text === PICTURE,
    `straightening the edge should straighten the text:\n${editor.text}`,
  );
}

{
  // A change that arrives while the canvas is routing starts over.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  editor.type((text) => text.replace("(2,0)", "(4,0)"));
  const { routeGraph } = editor.canvas;
  editor.canvas.routeGraph = async (model, signal) => {
    editor.canvas.routeGraph = routeGraph;
    editor.store.set(
      executeCommandAtom,
      updateNodeCommand(editor.node("A")!.id, { label: "Z" }),
    );
    return routeGraph(model, signal);
  };
  const stale = await editor.apply();
  expect(stale === null, "text should not overwrite a newer graph");
  await editor.sync();
  await editor.apply();
  await editor.sync();
  expect(
    editor.node("Z")?.x === 0 &&
      editor.node("B")?.x === 320 &&
      editor.text.includes("(b) at (4,0) {B}") &&
      editor.text.includes("{Z}"),
    `both changes should arrive:\n${editor.text}`,
  );

  const controller = new AbortController();
  editor.type((text) => text.replace("{Z}", "{Y}"));
  controller.abort();
  await editor.apply(controller.signal);
  expect(editor.node("Y") === undefined, "aborted text should not be applied");
  await editor.apply();
  expect(editor.node("Y") !== undefined, "the next attempt should apply it");
}

{
  // A drag is not interrupted by text that has just been typed.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  editor.type((text) => text.replace("{B}", "{C}"));
  editor.press();
  const pending = editor.apply();
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(editor.node("C") === undefined, "text should wait for a drag to end");
  const a = editor.node("A")!;
  editor.store.set(
    executeCommandAtom,
    createMoveNodesCommand("Move", { [a.id]: { x: a.x, y: a.y + 80 } }),
  );
  editor.release();
  await pending;
  await editor.sync();
  await editor.apply();
  await editor.sync();
  expect(
    editor.node("C") !== undefined && editor.node("A")!.y === a.y + 80,
    "both the drag and the text should count",
  );
}

{
  // A graph from elsewhere gets its own text, and undo brings the old one back.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  editor.type((text) => text.replace("\\end", "  \\draw (a\n\\end"));
  await editor.apply();
  const draft = editor.text;
  editor.store.set(clearGraphAtom);
  await editor.sync();
  expect(
    !editor.text.includes("the two ends") && editor.session?.draft === null,
    "clearing the graph should clear the text",
  );
  await editor.undo();
  expect(
    editor.text === draft,
    `undo should bring back the text with what was being typed:\n${editor.text}`,
  );
  editor.discard();
  expect(editor.text === PICTURE, "the text of the graph should be back too");

  const { graph } = editor;
  editor.store.set(replaceGraphModelAtom, {
    ...graph,
    nodes: graph.nodes.map((node) => ({ ...node, label: `${node.label}2` })),
  });
  await editor.sync();
  expect(
    !editor.text.includes("the two ends") && editor.text.includes("{A2}"),
    "an imported graph should not inherit the comments of the last one",
  );
}

{
  // An opened text brings its own graph, in one step of undo.
  const opened = PICTURE.replace("the two ends", "opened")
    .replace("{A}", "{P}")
    .replace("{B}", "{Q}");
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  editor.type((text) => text.replace("{B}", "{B"));
  await editor.apply();
  const { graph, text } = editor;
  const steps = editor.store.get(historyAtom).length;
  editor.store.set(openTikzTextAtom, opened);
  expect(
    editor.session === null &&
      editor.store.get(tikzHasWaitingTextAtom) &&
      editor.store.get(tikzHasTextAtom),
    "an opened text should wait for the canvas",
  );
  await editor.sync();
  expect(
    editor.text === opened && editor.graph === graph,
    "an opened text should be shown as it is",
  );
  const result = await editor.apply();
  await editor.sync();
  expect(
    result?.isNew === true &&
      editor.text === opened &&
      editor.graph.nodes.map(({ label }) => label).join("") === "PQ" &&
      editor.store.get(historyAtom).length === steps + 1,
    "an opened text should take the place of the graph in one step",
  );
  await editor.undo();
  expect(
    JSON.stringify(editor.graph) === JSON.stringify(graph) &&
      editor.text === text,
    `undo should bring back the old graph and what was being typed:\n${editor.text}`,
  );
  await editor.redo();
  expect(
    editor.text === opened,
    `half-typed text should stay with its own picture:\n${editor.text}`,
  );
  await editor.undo();
  expect(editor.text === text, "and it should be back with that picture");
}

{
  // An opened text with a mistake waits in the field.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  const { graph } = editor;
  const broken = "\\node (a) at (0,0) {A}";
  editor.store.set(openTikzTextAtom, broken);
  await editor.sync();
  await editor.apply();
  expect(
    editor.text === broken &&
      editor.graph === graph &&
      Boolean(editor.session?.draft?.problems?.length),
    "an opened text that cannot be read should leave the graph alone",
  );
  const a = editor.node("A")!;
  await editor.run(
    createMoveNodesCommand("Move", { [a.id]: { x: a.x, y: a.y - 80 } }),
  );
  await editor.run(addNodeCommand({ id: "n", label: "D", x: 80, y: 160 }));
  expect(
    editor.text === broken,
    `drawing should leave another picture alone:\n${editor.text}`,
  );
  await editor.edit((text) => `${text};`);
  expect(
    editor.text === `${broken};` && editor.graph.nodes.length === 1,
    "a corrected text should take the place of the graph",
  );
  await editor.undo();
  expect(
    editor.text.includes("% the two ends") && editor.text.includes("{D};"),
    `undo should bring back what was drawn meanwhile:\n${editor.text}`,
  );
  await editor.undo();
  await editor.undo();
  expect(editor.text === PICTURE, "the graph should still have its text");
}

{
  // Text and drafts survive a reload.
  const storage = new Map<string, string>();
  const editor = openEditor(storage);
  await editor.sync();
  await editor.edit(() => PICTURE);
  editor.type((text) => text.replace("{B}", "{B"));
  await editor.apply();
  storage.set(
    "graph-editor-tikz",
    JSON.stringify(toStoredTikz(editor.session!)),
  );
  const { text, graph } = editor;
  const id = "later";
  const reloaded = openEditor(storage, {
    ...graph,
    nodes: [...graph.nodes, { id, label: "N", x: 0, y: 160, order: 9 }],
  });
  await reloaded.sync();
  expect(
    reloaded.text.startsWith(text.slice(0, text.indexOf("{B"))) &&
      reloaded.text.includes("{B;") &&
      reloaded.text.includes("{N}"),
    `stored text should come back in line with the graph:\n${reloaded.text}`,
  );
  expect(
    Boolean(reloaded.session?.draft?.problems?.length),
    "a stored draft should still be a draft",
  );
  reloaded.discard();
  expect(
    reloaded.text.includes("{A}; % start"),
    "stored formatting should come back",
  );

  storage.set("graph-editor-tikz", '{"text":1}');
  const broken = openEditor(storage, graph);
  await broken.sync();
  expect(
    broken.text.includes("{A}") && !broken.text.includes("% start"),
    "unreadable stored text should be written anew",
  );
}

{
  // A new edge on the canvas appears in the text next to its kind.
  const editor = openEditor();
  await editor.sync();
  await editor.edit(() => PICTURE);
  await editor.run(addNodeCommand({ id: "n", label: "D", x: 80, y: 160 }));
  await editor.run(
    addEdgeCommand({ id: "e", source: editor.node("B")!.id, target: "n" }),
  );
  expect(
    editor.text.includes("{D};") &&
      /\\draw \(b\) -- \(\w+\);/.test(editor.text),
    `drawn elements should be written like the others:\n${editor.text}`,
  );
  expect(
    editor.text.startsWith(PICTURE.slice(0, PICTURE.indexOf("  \\draw"))),
    "drawing should leave the other lines alone",
  );
}

finish();

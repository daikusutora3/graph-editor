import { createStore } from "jotai/vanilla";
import { resolveStorageConflictAtom } from "@/features/graph-editor/shell/state/editor-actions";
import {
  executeCommandAtom,
  undoAtom,
  historyAtom,
} from "@/features/graph-editor/shell/state/history-atoms";
import { graphAtom } from "@/features/graph-editor/shell/state/graph-atoms";
import { replaceModelCommand } from "@/features/graph-editor/core/graph/graph-intents";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import {
  acceptStorageBaseline,
  cancelScheduledStoredGraphWrite,
  flushStoredGraphWrite,
  getStorageSnapshot,
  observeExternalStorage,
  readStoredGraph,
  scheduleStoredGraphWrite,
  uninstallStorageFlushListeners,
} from "@/features/graph-editor/adapters/browser/stored-graph";
import { GRAPH_STORAGE_KEY } from "@/features/graph-editor/adapters/browser/graph-storage-context";
import { TIKZ_STORAGE_KEY } from "@/features/graph-editor/adapters/browser/stored-tikz";
import { createVerification } from "../assertions";
const { expect, finish } = createVerification("Autosave");
const original = {
  window: Object.getOwnPropertyDescriptor(globalThis, "window"),
  document: Object.getOwnPropertyDescriptor(globalThis, "document"),
  navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
};
let raw: string | null = null;
let fail = false;
let writes = 0;
let locked = false;
let hold: (() => void) | null = null;
const storage = {
  getItem: (key: string) => {
    // The TikZ text beside the graph has a place of its own.
    if (key === TIKZ_STORAGE_KEY) return null;
    expect(key === GRAPH_STORAGE_KEY, "reads graph storage only");
    return raw;
  },
  setItem: (_key: string, value: string) => {
    expect(locked, "write occurs under exclusive lock");
    if (fail) throw new Error("quota");
    writes++;
    raw = value;
  },
};
const graph = createEmptyGraphModel();
const edited = {
  ...graph,
  nodes: [{ id: "a", label: "latest", order: 0, x: 0, y: 0 }],
};
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: storage,
    dispatchEvent() {},
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 1,
    clearTimeout() {},
  },
});
Object.defineProperty(globalThis, "document", {
  configurable: true,
  value: {
    addEventListener() {},
    removeEventListener() {},
    visibilityState: "visible",
  },
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    locks: {
      request: async (_name: string, callback: () => void) => {
        if (hold)
          await new Promise<void>((resolve) => {
            hold = resolve;
          });
        locked = true;
        try {
          callback();
        } finally {
          locked = false;
        }
      },
    },
  },
});
try {
  readStoredGraph();
  fail = true;
  scheduleStoredGraphWrite(graph);
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "failed" && raw === null,
    "failure retains the previous saved value",
  );
  scheduleStoredGraphWrite(edited);
  fail = false;
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "saved" && String(raw).includes("latest"),
    "retry saves the latest edit",
  );
  const saved = raw;
  scheduleStoredGraphWrite(graph);
  raw = JSON.stringify({
    ...edited,
    settings: { ...edited.settings, directed: true },
  });
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "conflict" && raw !== saved,
    "compare and write protect the other tab's content",
  );
  const count = writes;
  scheduleStoredGraphWrite(edited);
  await flushStoredGraphWrite();
  expect(
    writes === count,
    "conflict remains blocked until explicitly resolved",
  );
  acceptStorageBaseline(raw);
  hold = () => {};
  scheduleStoredGraphWrite(graph);
  const stale = flushStoredGraphWrite();
  scheduleStoredGraphWrite(edited);
  const release = hold as () => void;
  hold = null;
  release();
  await stale;
  expect(
    getStorageSnapshot().status === "pending" && writes === count,
    "stale lock callback cannot write or mark a newer edit saved",
  );
  await flushStoredGraphWrite();
  expect(writes === count + 1, "newest request can subsequently save");
  raw = "broken original";
  readStoredGraph();
  scheduleStoredGraphWrite(graph);
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "invalid" && raw === "broken original",
    "invalid original is preserved instead of overwritten",
  );
  observeExternalStorage(null);
  expect(
    getStorageSnapshot().status === "conflict",
    "external removal is also a conflict",
  );
  const store = createStore();
  store.set(executeCommandAtom, replaceModelCommand(edited));
  const reviewed = serializeGraphModel(graph);
  raw = reviewed;
  observeExternalStorage(raw);
  const beforeLoadWrites = writes;
  expect(
    store.set(resolveStorageConflictAtom, reviewed).status === "applied",
    "external document loads through an undoable operation",
  );
  await flushStoredGraphWrite();
  expect(
    writes === beforeLoadWrites && raw === reviewed,
    "loading does not write external data back",
  );
  store.set(undoAtom);
  expect(
    store.get(graphAtom).nodes[0]?.label === "latest",
    "external load can be undone",
  );
  const invalidBefore = store.get(graphAtom),
    invalidHistory = store.get(historyAtom),
    invalidBaseline = getStorageSnapshot();
  expect(
    store.set(resolveStorageConflictAtom, "broken").status === "rejected",
    "invalid external data rejects",
  );
  expect(
    store.get(graphAtom) === invalidBefore &&
      store.get(historyAtom) === invalidHistory &&
      getStorageSnapshot() === invalidBaseline,
    "rejected load preserves graph, history and storage baseline",
  );
  raw = serializeGraphModel(edited);
  store.set(resolveStorageConflictAtom, reviewed, true);
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "conflict" &&
      raw === serializeGraphModel(edited),
    "new graph cannot overwrite a newer external snapshot",
  );
  acceptStorageBaseline(raw);
  const lockWaiters: Array<() => void> = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      locks: {
        request: async (_name: string, callback: () => void) => {
          await new Promise<void>((resolve) => lockWaiters.push(resolve));
          locked = true;
          try {
            callback();
          } finally {
            locked = false;
          }
        },
      },
    },
  });
  scheduleStoredGraphWrite(graph);
  const duplicateCount = writes;
  const concurrentFlushes = [flushStoredGraphWrite(), flushStoredGraphWrite()];
  expect(lockWaiters.length === 2, "both flushes queue behind Web Locks");
  for (const releaseLock of lockWaiters) releaseLock();
  await Promise.all(concurrentFlushes);
  expect(
    writes === duplicateCount + 1 &&
      raw === serializeGraphModel(graph) &&
      getStorageSnapshot().status === "saved",
    "concurrent flushes write and complete one generation only once",
  );
  const queuedLocks: Array<{
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      locks: {
        request: async (_name: string, callback: () => void) => {
          await new Promise<void>((resolve, reject) => {
            queuedLocks.push({ resolve, reject });
          });
          locked = true;
          try {
            callback();
          } finally {
            locked = false;
          }
        },
      },
    },
  });
  scheduleStoredGraphWrite(edited);
  const successful = flushStoredGraphWrite();
  const obsoleteFailure = flushStoredGraphWrite();
  queuedLocks[0]!.resolve();
  await successful;
  queuedLocks[1]!.reject(new Error("Web Lock became unavailable"));
  await obsoleteFailure;
  expect(
    getStorageSnapshot().status === "saved" &&
      raw === serializeGraphModel(edited),
    "a redundant lock failure cannot mark an already completed edit unsaved",
  );
  acceptStorageBaseline(null);
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  scheduleStoredGraphWrite(edited);
  await flushStoredGraphWrite();
  expect(
    getStorageSnapshot().status === "unavailable",
    "no unlocked fallback when Web Locks is unavailable",
  );
} finally {
  cancelScheduledStoredGraphWrite();
  uninstallStorageFlushListeners();
  for (const key of ["window", "document", "navigator"] as const) {
    const descriptor = original[key];
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
}
finish();

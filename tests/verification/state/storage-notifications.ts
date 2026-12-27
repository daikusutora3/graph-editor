import { installStorageEnvironment } from "@/tests/fixtures/storage-environment";
import {
  flushStoredGraphWrite,
  getStorageSnapshot,
  observeExternalStorage,
  readStoredGraph,
  scheduleStoredGraphWrite,
  STORAGE_STATE_EVENT,
} from "@/features/graph-editor/adapters/browser/stored-graph";
import { GRAPH_STORAGE_KEY } from "@/features/graph-editor/adapters/browser/graph-storage-context";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { serializeGraphModel } from "@/features/graph-editor/core/graph/graph-json";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Storage notifications");
const model = {
  ...createEmptyGraphModel(),
  nodes: [{ id: "a", label: "A", order: 0, x: 0, y: 0 }],
};
let stored = serializeGraphModel(model);
let writes = 0;
let notifications = 0;
const events = new EventTarget();
let timeoutId = 0;
const timeouts = new Map<number, TimerHandler>();
const fakeWindow = {
  addEventListener: events.addEventListener.bind(events),
  removeEventListener: events.removeEventListener.bind(events),
  dispatchEvent: events.dispatchEvent.bind(events),
  localStorage: {
    getItem: (key: string) => (key === GRAPH_STORAGE_KEY ? stored : null),
    setItem: (_key: string, value: string) => {
      stored = value;
      writes++;
    },
  },
  setTimeout: (handler: TimerHandler) => {
    const id = ++timeoutId;
    timeouts.set(id, handler);
    return id;
  },
  clearTimeout: (id: number) => timeouts.delete(id),
};
const { restore } = installStorageEnvironment(fakeWindow);
try {
  readStoredGraph();
  events.addEventListener(STORAGE_STATE_EVENT, () => notifications++);
  let latest = model;
  for (let index = 0; index < 100; index++) {
    latest = { ...model, nodes: [{ ...model.nodes[0]!, x: index + 1 }] };
    scheduleStoredGraphWrite(latest, serializeGraphModel(latest));
  }
  console.log(`100 queued edits: ${notifications} storage notifications`);
  expect(notifications === 1, "queued edits notify pending only once");
  expect(timeouts.size === 1, "queued edits retain one save timer");
  expect(
    getStorageSnapshot().status === "pending",
    "pending status remains visible",
  );
  await flushStoredGraphWrite();
  expect(writes === 1, "flush writes only the latest queued graph");
  expect(
    stored === serializeGraphModel(latest),
    "latest graph is saved intact",
  );
  expect(
    notifications === 2 &&
      getStorageSnapshot().status === "saved" &&
      getStorageSnapshot().raw === stored,
    "saved status and changed raw document still notify",
  );

  const conflicting = serializeGraphModel(model);
  observeExternalStorage(conflicting);
  const conflictSnapshot = getStorageSnapshot();
  expect(
    notifications === 3 && conflictSnapshot.status === "conflict",
    "a conflicting document notifies",
  );
  observeExternalStorage(conflicting);
  expect(
    notifications === 3 && getStorageSnapshot() === conflictSnapshot,
    "the same conflict retains snapshot identity without another notification",
  );
  observeExternalStorage(null);
  expect(
    notifications === 4 && getStorageSnapshot().raw === null,
    "a different conflicting document still notifies",
  );
} finally {
  restore();
}
finish();

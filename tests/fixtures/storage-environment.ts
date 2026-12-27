import {
  cancelScheduledStoredGraphWrite,
  uninstallStorageFlushListeners,
} from "@/features/graph-editor/adapters/browser/stored-graph";
import { stubProperties } from "./stub-properties";

type LockRequest = (key: string, write: () => void) => Promise<void>;
export const immediateLock: LockRequest = async (_key, write) => write();

export function memoryStorage(items = new Map<string, string>()) {
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem(key: string, value: string) {
      items.set(key, value);
    },
    removeItem(key: string) {
      items.delete(key);
    },
  };
}

// Most suites explicitly flush writes. Only timer and event tests need to
// override the inert clock or attach real listeners.
export function installStorageEnvironment(
  overrides: {
    localStorage: Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;
    [key: string]: unknown;
  },
  request: LockRequest | null = immediateLock,
) {
  const navigatorStub: { locks?: { request: LockRequest } } = {};
  function setLockRequest(next: LockRequest | null) {
    if (next) navigatorStub.locks = { request: next };
    else delete navigatorStub.locks;
  }
  setLockRequest(request);
  const restoreGlobals = stubProperties(globalThis, {
    window: {
      dispatchEvent() {},
      addEventListener() {},
      removeEventListener() {},
      setTimeout: () => 1,
      clearTimeout() {},
      ...overrides,
    },
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    navigator: navigatorStub,
  });
  function restore() {
    try {
      cancelScheduledStoredGraphWrite();
      uninstallStorageFlushListeners();
    } finally {
      restoreGlobals();
    }
  }
  return { restore, setLockRequest };
}

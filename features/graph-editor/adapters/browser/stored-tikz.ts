import type { TikzRecord } from "../../io/tikz/tikz-record";
import { getGraphStorageContext } from "./graph-storage-context";

export const TIKZ_STORAGE_KEY = "graph-editor-tikz";
/** Longer texts are not kept, so that they never take the graph's own room. */
const MAX_STORED_CHARS = 500_000;

/** The TikZ text beside the stored graph, and typed text that it could not take. */
export type StoredTikz = TikzRecord & { draft: string | null };

function openStorage(): { storage: Storage; key: string } {
  const context = getGraphStorageContext();
  return context.kind === "example"
    ? {
        storage: window.sessionStorage,
        key: `${TIKZ_STORAGE_KEY}:${context.slug}`,
      }
    : { storage: window.localStorage, key: TIKZ_STORAGE_KEY };
}

export function readStoredTikz(): StoredTikz | null {
  if (typeof window === "undefined") return null;
  try {
    const { storage, key } = openStorage();
    const raw = storage.getItem(key);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return isStoredTikz(value) ? value : null;
  } catch {
    return null;
  }
}

/** Null removes the text: the graph alone is enough to write it again. */
export function writeStoredTikz(value: StoredTikz | null) {
  if (typeof window === "undefined") return;
  try {
    const { storage, key } = openStorage();
    const raw = value && JSON.stringify(value);
    if (raw && raw.length <= MAX_STORED_CHARS) storage.setItem(key, raw);
    else storage.removeItem(key);
  } catch {
    // The graph itself is saved on its own, so the text can be written again.
  }
}

function isStoredTikz(value: unknown): value is StoredTikz {
  if (!isRecord(value)) return false;
  const { text, view, nodeIds, edgeIds, generated, draft } = value;
  return (
    typeof text === "string" &&
    typeof generated === "boolean" &&
    (draft === null || typeof draft === "string") &&
    isRecord(view) &&
    [view.pxPerCm, view.x, view.y].every(Number.isFinite) &&
    (view.pxPerCm as number) > 0 &&
    isTextList(nodeIds) &&
    isTextList(edgeIds)
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isTextList = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

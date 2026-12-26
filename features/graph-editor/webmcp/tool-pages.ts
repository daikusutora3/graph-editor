export const MAX_PAGE_SIZE = 10;
const MATCH_PAGE_CHARS = 12_000;

export function hasValidPage(input: Record<string, unknown>): input is Record<
  string,
  unknown
> & {
  offset?: number;
  limit?: number;
  expectedRevision?: string;
} {
  const { offset, limit, expectedRevision } = input;
  return (
    (offset === undefined ||
      (typeof offset === "number" &&
        Number.isSafeInteger(offset) &&
        offset >= 0)) &&
    (limit === undefined ||
      (typeof limit === "number" &&
        Number.isSafeInteger(limit) &&
        limit >= 1 &&
        limit <= MAX_PAGE_SIZE)) &&
    (expectedRevision === undefined || typeof expectedRevision === "string")
  );
}

export function createToolPage<Item>(
  metadata: Record<string, unknown>,
  offset: number,
  total: number,
  maxChars = MATCH_PAGE_CHARS,
) {
  const items: Item[] = [];
  const result = () => ({
    ...metadata,
    offset,
    nextOffset: offset + items.length < total ? offset + items.length : null,
    items,
  });
  // Include metadata and the cursor when checking the serialized response.
  function append(item: Item) {
    items.push(item);
    if (JSON.stringify(result()).length <= maxChars) return true;
    items.pop();
    return false;
  }
  return { result, append };
}

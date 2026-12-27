import type { Resolution, ToolFailure } from "./tool-primitives";

const MAX_PAGE_SIZE = 10;
const MATCH_PAGE_CHARS = 12_000;

type PageInput = {
  offset?: number;
  limit?: number;
  expectedRevision?: string;
};

export function pageFields(descriptions: Record<keyof PageInput, string>) {
  return {
    offset: { type: "integer", minimum: 0, description: descriptions.offset },
    limit: {
      type: "integer",
      minimum: 1,
      maximum: MAX_PAGE_SIZE,
      description: descriptions.limit,
    },
    expectedRevision: {
      type: "string",
      description: descriptions.expectedRevision,
    },
  };
}

export function hasValidPage<Input extends Record<string, unknown>>(
  input: Input,
): input is Input & PageInput {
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

export function pageRevision({ expectedRevision }: PageInput, current: string) {
  return expectedRevision === undefined || expectedRevision === current
    ? current
    : null;
}

export function createToolPage<Items extends readonly object[]>(
  { offset = 0, limit = MAX_PAGE_SIZE }: PageInput,
  matches: Items,
  {
    metadata,
    tooLarge,
    maxChars = MATCH_PAGE_CHARS,
    project,
  }: {
    metadata: Record<string, unknown>;
    tooLarge: () => ToolFailure;
    maxChars?: number;
    project?: (item: Items[number]) => Resolution<object>;
  },
) {
  const items: object[] = [];
  const result = () => ({
    ...metadata,
    offset,
    nextOffset:
      offset + items.length < matches.length ? offset + items.length : null,
    items,
  });
  // Only inspect the requested page. Include metadata and the cursor in its budget.
  const end = Math.min(matches.length, offset + limit);
  for (let index = offset; index < end; index++) {
    const item = matches[index];
    const projected = project?.(item);
    if (projected && "error" in projected) return projected.error;
    items.push(projected?.value ?? item);
    if (JSON.stringify(result()).length <= maxChars) continue;
    items.pop();
    if (!items.length) return tooLarge();
    break;
  }
  return result();
}

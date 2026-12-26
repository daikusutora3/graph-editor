import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { createStore } from "jotai/vanilla";
import { registerGraphWebMcp } from "@/features/graph-editor/webmcp/graph-webmcp";
import type { WebMcpTool } from "@/features/graph-editor/webmcp/webmcp-types";

const store = createStore();
const releases: number[] = [];
const registered = new Map<string, WebMcpTool>();
const dispose = registerGraphWebMcp(
  {
    async registerTool(tool, { signal }) {
      if (tool.name === "replace_graph" || tool.name === "add_node")
        throw new Error("registration unavailable");
      registered.set(tool.name, tool);
      signal.addEventListener("abort", () => registered.delete(tool.name), {
        once: true,
      });
    },
  },
  {
    ...store,
    sub(atom, listener) {
      const off = store.sub(atom, listener);
      const index = releases.push(0) - 1;
      return () => {
        releases[index]++;
        off();
      };
    },
  },
  () => {},
);

// The first tools are visible before the rejected registrations settle.
await Promise.resolve();
const read = registered.get("get_graph_summary");
assert.ok(read);
await setImmediate();
assert.equal(registered.size, 0, "one failed tool cancels the whole session");
assert.deepEqual(
  releases,
  [1, 1],
  "both editor subscriptions are released once",
);
assert.equal(((await read.execute({})) as { code: string }).code, "cancelled");
dispose();
assert.deepEqual(releases, [1, 1], "unmount after a failure is idempotent");
console.log("WebMCP registration cleanup passed");

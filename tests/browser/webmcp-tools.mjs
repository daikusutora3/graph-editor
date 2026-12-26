import assert from "node:assert/strict";
import webMcpToolNames from "../fixtures/webmcp-tools.json" with { type: "json" };

export async function waitForWebMcpTools(page) {
  let names = [];
  for (let attempt = 0; attempt < 100; attempt++) {
    // Registration is asynchronous. Poll sequentially until every tool is visible.
    // oxlint-disable-next-line no-await-in-loop
    const tools = await page.webmcp.tools();
    names = tools.map((tool) => tool.name).sort();
    if (names.length >= webMcpToolNames.length) break;
    // oxlint-disable-next-line no-await-in-loop
    await page.waitForTimeout(100);
  }
  assert.deepEqual(names, webMcpToolNames);
}

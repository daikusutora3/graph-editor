import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function readCheckoutKernel(root: string) {
  const manifest = readFileSync(
    `${root}/features/graph-editor/compute/kernel-asset.ts`,
    "utf8",
  );
  const url = manifest.match(/"(\/wasm\/graph-kernels\.[\da-f]+\.wasm)"/)?.[1];
  if (!url) throw new Error("Missing baseline Wasm URL");
  return readFileSync(`${root}/public${url}`);
}

export async function initializeCheckout(root: string) {
  const base = `${root}/features/graph-editor`;
  const runtime: typeof import("@/features/graph-editor/compute/rust-kernel") =
    await import(pathToFileURL(`${base}/compute/rust-kernel.ts`).href);
  await runtime.initializeRustKernelFromBytes(readCheckoutKernel(root));
  return base;
}

type RoutingModule =
  typeof import("@/features/graph-editor/core/layout/edge-routing");

export type RoutingBackend = {
  name: string;
  route: RoutingModule["createEdgeRoutingTask"];
};

export async function checkoutRouting(
  root: string,
  name: string,
): Promise<RoutingBackend> {
  const base = await initializeCheckout(root);
  const routing: RoutingModule = await import(
    pathToFileURL(`${base}/core/layout/edge-routing.ts`).href
  );
  return { name, route: routing.createEdgeRoutingTask };
}

import { readFileSync } from "node:fs";
import { RUST_KERNEL_URL } from "@/features/graph-editor/compute/kernel-asset";
import { initializeRustKernelFromBytes } from "@/features/graph-editor/compute/rust-kernel";

export const kernelFile = new URL(
  `../../public${RUST_KERNEL_URL}`,
  import.meta.url,
);

// Keep initialization explicit so tests can exercise the JavaScript path first.
export function loadTestKernel(file: string | URL = kernelFile) {
  return initializeRustKernelFromBytes(readFileSync(file));
}

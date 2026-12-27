import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
export const kernelCrate = resolve(root, "rust/graph-kernels");

export function runCargo(args: string[]) {
  const localCargo = resolve(root, ".local-bin/rust/cargo/bin/cargo");
  const useLocal = existsSync(localCargo);
  const environment = { ...process.env };
  if (useLocal) {
    environment.CARGO_HOME = resolve(root, ".local-bin/rust/cargo");
    environment.RUSTUP_HOME = resolve(root, ".local-bin/rust/rustup");
  }
  return spawnSync(
    useLocal ? localCargo : "cargo",
    [...args, "--offline", "--locked"],
    {
      cwd: kernelCrate,
      env: environment,
      stdio: "inherit",
    },
  );
}

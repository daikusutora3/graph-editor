import { runCargo } from "./rust-toolchain";

const result = runCargo(["test"]);
if (result.error) throw result.error;
process.exit(result.status ?? 1);

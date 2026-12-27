import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

// Preserve entry order in saved routing baselines. JSON.stringify ignores Map entries.
export function outputSignature(value: unknown) {
  return sha256(JSON.stringify(value instanceof Map ? [...value] : value));
}

export function hashFile(path: string) {
  return sha256(readFileSync(path));
}

export function fileIdentity(file: string | URL) {
  const path = typeof file === "string" ? file : fileURLToPath(file);
  return { path, sha256: hashFile(path) };
}

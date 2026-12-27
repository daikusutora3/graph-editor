import { spawnSync } from "node:child_process";
import { normalizePrivacyValues } from "./privacy-check-core";

const MAX_BUFFER = 64 * 1024 * 1024;

export function git(args: string[], options?: { allowFailure?: boolean }) {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
  });

  if (result.status !== 0 && !options?.allowFailure) {
    throw new Error("Git command failed");
  }

  return result;
}

export function readLocalConfig(key: string) {
  const result = git(["config", "--local", "--get-all", key], {
    allowFailure: true,
  });

  return result.status === 0
    ? normalizePrivacyValues(result.stdout.split("\n"))
    : [];
}

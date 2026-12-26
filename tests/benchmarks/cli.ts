import { resolve } from "node:path";

export function argument(flag: string) {
  const index = process.argv.indexOf(flag, 2);
  if (index < 0) return;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--"))
    throw new Error(`Missing value for ${flag}`);
  return value;
}

export function optionalPath(flag: string) {
  const value = argument(flag);
  return value && resolve(value);
}

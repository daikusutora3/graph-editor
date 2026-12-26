import { readFileSync } from "node:fs";

// Follow the local stylesheets in the same order as the shared entry point.
const entry = new URL("../../app/globals.css", import.meta.url);
export const globalStyles = readFileSync(entry, "utf8").replace(
  /^@import ["'](\.\/styles\/[^"']+\.css)["'];/gm,
  (_, file: string) => readFileSync(new URL(file, entry), "utf8"),
);

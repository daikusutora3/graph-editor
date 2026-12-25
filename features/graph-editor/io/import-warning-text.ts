import type { ImportFormatKind, ImportWarning } from "./import-types";

const formatNames: Record<ImportFormatKind, string> = {
  "contest-edge-list": "edge list",
  "tree-edge-list": "tree edge list",
  "parent-list": "parent list",
  "weighted-parent-list": "weighted parent list",
  "edge-pairs": "edge pair list",
  "adjacency-list": "adjacency list",
  "adjacency-matrix": "adjacency matrix",
  json: "Graph Editor JSON document",
  tikz: "TikZ picture",
};

const count = (value: number) => value.toLocaleString("en-US");
const plural = (value: number, noun: string) =>
  `${value} ${noun}${value === 1 ? "" : "s"}`;

export function describeImportWarning(w: ImportWarning): string {
  const at = "line" in w ? `Line ${w.line}: ` : "";

  switch (w.code) {
    case "empty-input":
      return "Empty input.";
    case "text-too-long":
      return `${at}${w.field === "node-label" ? "node label" : "edge weight"} has ${count(w.count)} characters; maximum is ${count(w.limit)}.`;
    case "too-large":
      return `Import is too large: ${count(w.count)} ${
        w.kind === "input"
          ? "input characters"
          : w.kind === "adjacency-entries"
            ? "adjacency list entries"
            : w.kind
      }, maximum is ${count(w.limit)}.`;
    case "invalid-format":
      return `Input is not a valid ${formatNames[w.formatKind]}.`;
    case "unsupported-format":
      return "Input does not match a supported graph format.";
    case "ambiguous-formats":
      return "Input matches multiple graph formats. Select a format before applying.";
    case "maybe-weighted-parent-list":
      return "Input may be a weighted parent list. If the second value on each row is an edge weight, select Weighted parent list manually.";
    case "missing-edges":
      return `Expected ${plural(w.expected, "edge")}, found ${w.found}.`;
    case "extra-edge-lines":
      return `Ignored ${plural(w.count, "extra edge line")}.`;
    case "expected-integers":
      return `${at}expected ${plural(w.expected, "integer")} (${w.shape}), got ${w.got}.`;
    case "node-out-of-range":
      return `${at}node ${w.source} or ${w.target} is outside the range ${w.min}–${w.max}.`;
    case "weight-not-numeric":
      return `${at}weight must be numeric.`;
    case "missing-source":
      return `${at}missing source node.`;
    case "missing-target":
      return `${at}missing target node.`;
    case "expected-header":
      return `${at}expected "N M", got "${w.got}".`;
    case "invalid-node-count":
      return `${at}invalid node count.`;
    case "invalid-edge-count":
      return `${at}invalid edge count.`;
    case "tikz-problem":
      return `${at}TikZ cannot be read (${w.problem}${w.detail ? `: ${w.detail}` : ""}).`;
    case "tikz-not-shown":
      return `${plural(w.count, "TikZ command")} cannot be shown in the drawing.`;
  }
}

import { lineCycleGraph, withDocumentNodeOrder } from "./cycle-graphs";

export function jsonImportGraph(nodeCount: number, edgeCount: number) {
  return withDocumentNodeOrder(
    lineCycleGraph(nodeCount, edgeCount, {
      spacing: 20,
      label: "頂点".repeat(40),
      edgeLabel: "辺".repeat(80),
    }),
  );
}

export function matrix(
  size: number,
  cell: (source: number, target: number) => string,
  separator = " ",
) {
  return Array.from({ length: size }, (_, source) =>
    Array.from({ length: size }, (_cell, target) => cell(source, target)).join(
      separator,
    ),
  ).join("\n");
}

export function sparsePathMatrix(size: number) {
  return matrix(size, (source, target) =>
    Math.abs(source - target) === 1 ? "1" : "0",
  );
}

export function weightedDirectedMatrix(size: number) {
  return matrix(size, (source, target) =>
    target > source && target <= source + 5 ? "2" : "0",
  );
}

export function largeEdgeList() {
  return `1000 5000\n${Array.from(
    { length: 5000 },
    (_, index) => `${index % 1000} ${(index * 71 + 1) % 1000}`,
  ).join("\n")}`;
}

/** File metadata is also used by the code editor without loading the exporters. */
const plainText = {
  extension: "txt",
  mimeType: "text/plain;charset=utf-8",
} as const;

export const GRAPH_EXPORT_FORMATS = [
  { value: "edge-list", ...plainText },
  { value: "adjacency-list", ...plainText },
  { value: "adjacency-matrix", ...plainText },
  { value: "json", extension: "json", mimeType: "application/json" },
  {
    value: "tikz",
    extension: "tex",
    mimeType: "application/x-tex;charset=utf-8",
  },
] as const;

export type GraphExportFormat = (typeof GRAPH_EXPORT_FORMATS)[number]["value"];

export function getGraphExportFormat(format: GraphExportFormat) {
  return (
    GRAPH_EXPORT_FORMATS.find((item) => item.value === format) ??
    GRAPH_EXPORT_FORMATS[0]
  );
}
